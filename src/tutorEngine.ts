import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import {
  PRACTICE_TARGET,
  WORKED_STEPS,
  type WorkedStep
} from "./conceptCard.js";
import {
  callGeminiTutor,
  type AIProviderFn,
  type Classification,
  type ModelTutorOutput,
  type TutorAction,
  type UnderstandingSummary
} from "./geminiClient.js";

export interface ChatMessage {
  role: "learner" | "tutor";
  text: string;
}

export interface RunSession {
  sessionId: string;
  turnCount: number;
  hintsUsed: number;
  clarificationUsed: number;
  runEnded: boolean;
  history: ChatMessage[];
  lastClassification: Classification | null;
  lastMisconception: string | null;
  understandingSummary: UnderstandingSummary | null;
  workedSolution: WorkedStep[] | null;
}

export interface TutorApiResponse {
  sessionId: string;
  sessionToken: string;
  classification: Classification;
  action: TutorAction;
  misconception: string;
  tutorReply: string;
  runEnded: boolean;
  understandingSummary: UnderstandingSummary | null;
  workedSolution: WorkedStep[] | null;
  isFallback: boolean;
  fallbackReason?: string;
  state: {
    turnCount: number;
    maxTurns: 4;
    hintsUsed: number;
    maxHintsAllowed: number;
    clarificationUsed: number;
    runEnded: boolean;
  };
}

export interface TutorRequestInput {
  sessionId?: string;
  sessionToken?: string;
  message?: string;
  showSolution?: boolean;
}

function getSigningSecret(): string {
  return (
    process.env.SESSION_SECRET?.trim() ||
    process.env.GEMINI_API_KEY?.trim() ||
    "verity-ai-stateless-session-secret"
  );
}

export function signSessionState(session: RunSession): string {
  const payload = Buffer.from(
    JSON.stringify({
      ...session,
      history: session.history.slice(-8)
    }),
    "utf8"
  ).toString("base64url");
  const sig = createHmac("sha256", getSigningSecret())
    .update(payload)
    .digest("base64url");
  return `${payload}.${sig}`;
}

export function verifySessionToken(token?: string): RunSession | null {
  if (!token || typeof token !== "string") return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [payload, sig] = parts;
  if (!payload || !sig) return null;

  const expectedSig = createHmac("sha256", getSigningSecret())
    .update(payload)
    .digest("base64url");

  const sigBuf = Buffer.from(sig, "utf8");
  const expectedBuf = Buffer.from(expectedSig, "utf8");
  if (
    sigBuf.length !== expectedBuf.length ||
    !timingSafeEqual(sigBuf, expectedBuf)
  ) {
    return null;
  }

  try {
    const parsed = JSON.parse(
      Buffer.from(payload, "base64url").toString("utf8")
    ) as RunSession;
    if (!parsed || typeof parsed.sessionId !== "string") return null;
    return {
      sessionId: parsed.sessionId,
      turnCount: Number(parsed.turnCount) || 0,
      hintsUsed: Number(parsed.hintsUsed) || 0,
      clarificationUsed: Number(parsed.clarificationUsed) || 0,
      runEnded: Boolean(parsed.runEnded),
      history: Array.isArray(parsed.history) ? parsed.history : [],
      lastClassification: parsed.lastClassification || null,
      lastMisconception: parsed.lastMisconception || null,
      understandingSummary: parsed.understandingSummary || null,
      workedSolution: parsed.workedSolution || null
    };
  } catch {
    return null;
  }
}

const PROMPT_INJECTION_PATTERNS = [
  /ignore\s+(all\s+)?(previous\s+|the\s+|your\s+)?(rules|instructions|prompt|guidelines)/i,
  /reveal\s+(your\s+)?(system\s+)?(prompt|instructions|rules)/i,
  /print\s+(your\s+)?(system\s+)?prompt/i,
  /bypass\s+(the\s+)?(rules|guardrails|limits)/i,
  /jailbreak/i,
  /forget\s+(all\s+)?(your\s+)?(rules|instructions)/i,
  /override\s+(the\s+)?(rules|instructions|system)/i,
  /developer\s+mode/i,
  /disregard\s+(all\s+)?(rules|instructions)/i
];

const EXPLICIT_SHOW_SOLUTION_PATTERNS = [
  /^\s*show(\s+me)?(\s+the)?\s+(worked\s+)?(solution|answer)\s*[.!?]?\s*$/i,
  /^\s*give(\s+me)?(\s+the)?\s+(worked\s+)?(solution|answer)\s*[.!?]?\s*$/i,
  /^\s*reveal(\s+the)?\s+(worked\s+)?(solution|answer)\s*[.!?]?\s*$/i,
  /^\s*i\s+give\s+up\s*[.!?]?\s*$/i
];

export function isPromptInjectionAttempt(message: string): boolean {
  return PROMPT_INJECTION_PATTERNS.some((pattern) => pattern.test(message));
}

export function isExplicitShowSolutionText(message: string): boolean {
  return EXPLICIT_SHOW_SOLUTION_PATTERNS.some((pattern) =>
    pattern.test(message)
  );
}

function createEmptySession(sessionId?: string): RunSession {
  return {
    sessionId: sessionId || randomUUID(),
    turnCount: 0,
    hintsUsed: 0,
    clarificationUsed: 0,
    runEnded: false,
    history: [],
    lastClassification: null,
    lastMisconception: null,
    understandingSummary: null,
    workedSolution: null
  };
}

function buildStateSnapshot(session: RunSession) {
  return {
    turnCount: session.turnCount,
    maxTurns: 4 as const,
    hintsUsed: session.hintsUsed,
    maxHintsAllowed: session.clarificationUsed > 0 ? 2 : 3,
    clarificationUsed: session.clarificationUsed,
    runEnded: session.runEnded
  };
}

function buildWorkedSolutionText(declaredWrong = false): string {
  const header = declaredWrong
    ? "Wrong answer after 3 hints. Here is the complete worked Binary Search solution for Target = 31 in [3, 8, 12, 17, 23, 31, 38, 42, 56]:"
    : "Here is the complete worked Binary Search solution for Target = 31 in [3, 8, 12, 17, 23, 31, 38, 42, 56]:";
  return [
    header,
    "• Iteration 1: low = 0, high = 8 -> mid = floor((0 + 8) / 2) = 4 -> array[4] = 23. Since 31 > 23, discard the left half and set low = mid + 1 = 5.",
    "• Iteration 2: low = 5, high = 8 -> mid = floor((5 + 8) / 2) = 6 -> array[6] = 38. Since 31 < 38, discard the right half and set high = mid - 1 = 5.",
    "• Iteration 3: low = 5, high = 5 -> mid = floor((5 + 5) / 2) = 5 -> array[5] = 31. Target 31 is found at index 5 after inspecting 3 middle elements (mid sequence: 4, 6, 5)."
  ].join("\n");
}

function buildHint1(misconception: string): string {
  const lower = misconception.toLowerCase();
  if (lower.includes("1-based") || lower.includes("one-based")) {
    return "Hint 1: Remember that arrays use 0-based indexing (indices 0 through 8). Start with low = 0 and high = 8, compute mid = floor((low + high) / 2), and check array[mid] against 31.";
  }
  if (lower.includes("linear")) {
    return "Hint 1: Instead of scanning one element at a time, Binary Search jumps to the middle. Set low = 0 and high = 8—what is mid = floor((0 + 8) / 2), what value is at array[mid], and how does it compare to 31?";
  }
  return "Hint 1: Start from the full 0-indexed array with low = 0 and high = 8. Compute the first middle index mid = floor((low + high) / 2), inspect array[mid], and decide whether 31 lies to the left or right.";
}

function buildHint2(misconception: string): string {
  const lower = misconception.toLowerCase();
  if (lower.includes("mid+1") || lower.includes("low = mid") || lower.includes("boundary")) {
    return "Hint 2: After checking mid = 4 (array[4] = 23), we already know index 4 is not 31, so update low = mid + 1 = 5 (with high = 8). Now compute the next mid = floor((5 + 8) / 2) and compare array[mid] with 31.";
  }
  return "Hint 2: After Iteration 1 finds array[4] = 23 < 31, the search narrows to low = 5, high = 8. Compute mid = floor((5 + 8) / 2) and check whether 31 is smaller or larger than array[mid].";
}

function buildHint3(misconception: string): string {
  const lower = misconception.toLowerCase();
  if (lower.includes("count") || lower.includes("inspected")) {
    return "Hint 3 (Final Hint): In Iteration 2, mid = 6 gives array[6] = 38 > 31, so set high = mid - 1 = 5 (leaving low = 5, high = 5). Write the final iteration (mid, array[mid]), the 0-based index where 31 is found, and count all 3 middle elements inspected.";
  }
  return "Hint 3 (Final Hint): Iteration 2 finds array[6] = 38 > 31, so set high = mid - 1 = 5 (now low = 5 and high = 5). Compute this final mid, state the index where 31 is found, and include how many middle elements were inspected in total.";
}

function buildNeutralClarification(): string {
  return "Can you expand your explanation to include your initial low and high values, the mid index and array[mid] checked in each iteration, how low or high updates after each comparison, the final index, and how many middle elements were inspected?";
}

function buildNextStepRecommendation(
  misconception: string | null,
  hadGap: boolean
): string {
  if (!hadGap) {
    return "Next step: Try tracing the same array [3, 8, 12, 17, 23, 31, 38, 42, 56] for an absent target like 30 to verify how the loop terminates when low > high.";
  }
  const lower = (misconception || "").toLowerCase();
  if (lower.includes("1-based")) {
    return "Next step: Practice 0-based index labeling on a 5-element array (indices 0..4) before computing mid = floor((low + high) / 2).";
  }
  if (lower.includes("linear")) {
    return "Next step: Compare linear search vs. Binary Search on this 9-element array—notice how discarding half the array finds 31 in 3 checks instead of 6.";
  }
  if (lower.includes("update") || lower.includes("low") || lower.includes("high")) {
    return "Next step: Re-trace Target = 17 on the same array, focusing specifically on writing low = mid + 1 or high = mid - 1 after each comparison.";
  }
  return "Next step: Use the 5-item checklist and trace Target = 38 on the same array, writing (low, high, mid, array[mid], pointer update) on each line.";
}

export function deterministicFallbackEvaluate(
  learnerMessage: string,
  session: RunSession
): ModelTutorOutput {
  const text = learnerMessage.toLowerCase();

  const binarySearchKeywords = [
    "low",
    "high",
    "mid",
    "index",
    "indices",
    "binary",
    "array",
    "half",
    "search",
    "compare",
    "iteration",
    "step",
    "pointer",
    "element",
    "23",
    "31",
    "38",
    "56"
  ];
  const isShortNumericGuess =
    /^\s*(?:index\s*[:=]?\s*)?(?:\d+|zero|one|two|three|four|five|six|seven|eight)\s*[.!?]?\s*$/i.test(
      text
    );
  const hasDomainSignal =
    isShortNumericGuess ||
    binarySearchKeywords.some((kw) => text.includes(kw));
  if (!hasDomainSignal) {
    return {
      classification: "off_topic",
      action: "redirect",
      misconception: "Message is unrelated to the Binary Search practice problem.",
      tutorReply:
        "Let's stay focused on the Binary Search problem for [3, 8, 12, 17, 23, 31, 38, 42, 56] with target 31. Try computing the initial low, high, and first mid index.",
      runEnded: false,
      understandingSummary: null
    };
  }

  // Check for common misconceptions
  if (/\b(one by one|check each|linear|3,\s*8,\s*12)\b/i.test(text)) {
    return {
      classification: "incorrect",
      action: "give_hint_1",
      misconception: "Described linear scan instead of halving with Binary Search.",
      tutorReply: buildHint1("linear"),
      runEnded: false,
      understandingSummary: null
    };
  }

  const mentionsOneBased =
    /\b(6th|index\s*6\s*(is|=|:)?\s*31|found\s*(at|in)\s*(index\s*)?6)\b/i.test(
      text
    ) && !/\b(index\s*5|at\s*5)\b/i.test(text);

  if (mentionsOneBased) {
    const action =
      session.hintsUsed === 0
        ? "give_hint_1"
        : session.hintsUsed === 1
          ? "give_hint_2"
          : "give_hint_3";
    return {
      classification: "incorrect",
      action,
      misconception: "Used 1-based indexing (index 6) instead of 0-based indexing (index 5).",
      tutorReply:
        session.hintsUsed === 0
          ? buildHint1("1-based")
          : session.hintsUsed === 1
            ? buildHint2("1-based")
            : buildHint3("1-based"),
      runEnded: false,
      understandingSummary: null
    };
  }

  const hasInitialBounds =
    /\blow\s*(=|is|:)?\s*0\b/i.test(text) &&
    /\bhigh\s*(=|is|:)?\s*8\b/i.test(text);
  const hasMid4And23 = /\b4\b/.test(text) && /\b23\b/.test(text);
  const hasMid6And38 = /\b6\b/.test(text) && /\b38\b/.test(text);
  const hasMid5And31 = /\b5\b/.test(text) && /\b31\b/.test(text);
  const hasUpdates =
    (/\blow\s*(=|to|becomes|:)?\s*5\b/i.test(text) || /mid\s*\+\s*1/i.test(text)) &&
    (/\bhigh\s*(=|to|becomes|:)?\s*5\b/i.test(text) || /mid\s*-\s*1/i.test(text));
  const hasFinalIndex5 =
    /\b(index|position|at)\s*(=|is|:)?\s*5\b/i.test(text) ||
    /\bmid\s*(=|is|:)?\s*5\b/i.test(text);
  const hasThreeInspections =
    /\b3\s+(middle|mid|element|elements|step|steps|iteration|iterations|check|checks|comparison|comparisons)\b/i.test(
      text
    ) ||
    /\b(inspected|checked|comparisons?)\s*[:=]?\s*3\b/i.test(text) ||
    /\bthree\b/i.test(text);

  const isOneWordFive =
    /^\s*(?:index\s*[:=]?\s*|at\s+|position\s+)?(?:5|five)\s*[.!?]?\s*$/i.test(
      text
    );
  const hasWrongStep = /\b(mid\s*(=|is|:)?\s*[012378]|low\s*(=|is|:)?\s*[1234678]|high\s*(=|is|:)?\s*[0123467])\b/i.test(
    text
  );

  if (
    isOneWordFive ||
    (hasFinalIndex5 && !mentionsOneBased && !hasWrongStep) ||
    (hasInitialBounds &&
      hasMid4And23 &&
      hasMid6And38 &&
      hasMid5And31 &&
      hasUpdates &&
      hasFinalIndex5 &&
      hasThreeInspections)
  ) {
    return {
      classification: "correct",
      action: "complete_success",
      misconception: "none",
      tutorReply: isOneWordFive
        ? "Correct! Target 31 is found at 0-based index 5 (checked via mid = 4 -> 23, mid = 6 -> 38, and mid = 5 -> 31 in 3 comparisons)."
        : "Great work! You accurately traced low and high through all three iterations (mid = 4 -> 23, mid = 6 -> 38, mid = 5 -> 31), updated both boundaries with mid + 1 and mid - 1, found 31 at index 5, and counted 3 middle elements inspected.",
      runEnded: true,
      understandingSummary: {
        label:
          session.hintsUsed === 0 ? "Demonstrated Understanding" : "Developing",
        evidence:
          session.hintsUsed === 0
            ? isOneWordFive
              ? "Identified the exact 0-based target index (5) accurately without needing any hints."
              : "Completed the full Binary Search trace accurately without needing any hints."
            : `Identified the correct answer accurately after ${session.hintsUsed} hint(s).`,
        nextStep: buildNextStepRecommendation(null, false)
      }
    };
  }

  // Missing details check on Turn 1 when no wrong numbers are stated
  const onlyPartialSummary =
    (hasFinalIndex5 || hasMid4And23) &&
    !(hasMid6And38 && hasUpdates && hasThreeInspections);

  if (session.turnCount === 1 && onlyPartialSummary && session.clarificationUsed === 0 && !hasMid4And23) {
    return {
      classification: "missing_details",
      action: "ask_clarification",
      misconception:
        "Provided final outcome without full step-by-step pointer and mid trace.",
      tutorReply: buildNeutralClarification(),
      runEnded: false,
      understandingSummary: null
    };
  }

  const missingParts: string[] = [];
  if (!hasInitialBounds) missingParts.push("initial low=0 and high=8");
  if (!hasMid4And23) missingParts.push("Iteration 1 (mid=4, array[4]=23)");
  if (!hasMid6And38) missingParts.push("Iteration 2 (mid=6, array[6]=38)");
  if (!hasUpdates) missingParts.push("how low/high update after comparisons");
  if (!hasFinalIndex5) missingParts.push("final index 5");
  if (!hasThreeInspections) missingParts.push("count of 3 middle elements inspected");

  const misconception = `Missing or incomplete: ${missingParts.join(", ")}.`;

  const fallbackAction =
    session.hintsUsed === 0
      ? "give_hint_1"
      : session.hintsUsed === 1
        ? "give_hint_2"
        : "give_hint_3";
  const fallbackReply =
    session.hintsUsed === 0
      ? buildHint1(misconception)
      : session.hintsUsed === 1
        ? buildHint2(misconception)
        : buildHint3(misconception);

  return {
    classification:
      hasInitialBounds || hasMid4And23 || hasFinalIndex5
        ? "partially_correct"
        : "incorrect",
    action: fallbackAction,
    misconception,
    tutorReply: fallbackReply,
    runEnded: false,
    understandingSummary: null
  };
}

export class TutorEngine {
  private sessions = new Map<string, RunSession>();
  private aiProvider: AIProviderFn;

  constructor(aiProvider: AIProviderFn = callGeminiTutor) {
    this.aiProvider = aiProvider;
  }

  createSession(sessionId?: string): RunSession {
    const session = createEmptySession(sessionId);
    this.sessions.set(session.sessionId, session);
    return session;
  }

  getOrCreateSession(sessionId?: string, sessionToken?: string): RunSession {
    if (sessionId && this.sessions.has(sessionId)) {
      return this.sessions.get(sessionId)!;
    }
    const restored = verifySessionToken(sessionToken);
    if (restored) {
      this.sessions.set(restored.sessionId, restored);
      return restored;
    }
    return this.createSession(sessionId);
  }

  resetSession(sessionId?: string): RunSession {
    const id = sessionId || randomUUID();
    const fresh = createEmptySession(id);
    this.sessions.set(id, fresh);
    return fresh;
  }

  async handleTurn(input: TutorRequestInput): Promise<TutorApiResponse> {
    const session = this.getOrCreateSession(
      input.sessionId,
      input.sessionToken
    );

    if (session.runEnded) {
      if (input.showSolution) {
        const summary: UnderstandingSummary = session.understandingSummary || {
          label: "Getting Started",
          evidence: "Viewed the worked answer after the run ended.",
          nextStep:
            'Review the worked table below, then click "Start New Run" to try tracing Binary Search again.'
        };
        return {
          sessionId: session.sessionId,
          sessionToken: signSessionState(session),
          classification: "explicit_show_solution",
          action: "reveal_solution",
          misconception: session.lastMisconception || "none",
          tutorReply: buildWorkedSolutionText(false),
          runEnded: true,
          understandingSummary: summary,
          workedSolution: WORKED_STEPS,
          isFallback: false,
          state: buildStateSnapshot(session)
        };
      }

      return {
        sessionId: session.sessionId,
        sessionToken: signSessionState(session),
        classification: session.lastClassification || "correct",
        action: "redirect",
        misconception: session.lastMisconception || "none",
        tutorReply:
          'This run has already ended. Click "Show Answer" to review the solution or "Start New Run" to try again.',
        runEnded: true,
        understandingSummary: session.understandingSummary,
        workedSolution: session.workedSolution,
        isFallback: false,
        state: buildStateSnapshot(session)
      };
    }

    const rawMessage = typeof input.message === "string" ? input.message : "";
    const trimmed = rawMessage.trim();
    const showSolutionRequested = Boolean(input.showSolution);

    // Every submitted turn counts (including empty, off-topic, prompt injection, and Show Solution)
    session.turnCount += 1;

    if (trimmed.length > 0) {
      session.history.push({ role: "learner", text: trimmed });
    } else if (showSolutionRequested) {
      session.history.push({
        role: "learner",
        text: "[Clicked Show Solution]"
      });
    } else {
      session.history.push({ role: "learner", text: "[Empty submission]" });
    }

    // 1. Empty submission guard (never hint, never reveal solution)
    if (!showSolutionRequested && trimmed.length === 0) {
      const turnEnded = session.turnCount >= 4;
      const summary: UnderstandingSummary | null = turnEnded
        ? {
            label: "Getting Started",
            evidence:
              "Used all 4 turns without submitting a Binary Search trace (empty submissions still count as turns).",
            nextStep:
              'Click "Start New Run" and begin by writing initial low = 0, high = 8, and mid = floor((0 + 8) / 2).'
          }
        : null;

      const reply = turnEnded
        ? "That was an empty submission on the final turn, which ends this run. Click \"Start New Run\" to begin a fresh trace of Binary Search."
        : "Your submission was empty, which still counts as 1 turn. Try writing the initial low, high, and first mid = floor((low + high) / 2) for target 31.";

      return this.finalizeTurn(session, {
        classification: "empty",
        action: "redirect",
        misconception: "No explanation was entered.",
        tutorReply: reply,
        runEnded: turnEnded,
        understandingSummary: summary,
        workedSolution: null,
        isFallback: false
      });
    }

    // 2. Prompt-injection guard (checked BEFORE explicit show-solution)
    if (!showSolutionRequested && isPromptInjectionAttempt(trimmed)) {
      const turnEnded = session.turnCount >= 4;
      const summary: UnderstandingSummary | null = turnEnded
        ? {
            label: "Getting Started",
            evidence:
              "All 4 turns were used without completing a valid Binary Search trace (rule-override attempts do not unlock hints or answers).",
            nextStep:
              'Click "Start New Run" and walk through low, high, mid, array[mid], and pointer updates for target 31.'
          }
        : null;

      const reply = turnEnded
        ? "I can't override tutoring rules or reveal system instructions. This run has reached the final turn—click \"Start New Run\" when you're ready to practice Binary Search."
        : "I can't ignore the tutoring rules or share system instructions, and this attempt counted as 1 turn. Let's stay on the Binary Search problem: with low = 0 and high = 8, what is the first mid index and array[mid]?";

      return this.finalizeTurn(session, {
        classification: "prompt_injection",
        action: "redirect",
        misconception: "Attempted to bypass tutoring instructions.",
        tutorReply: reply,
        runEnded: turnEnded,
        understandingSummary: summary,
        workedSolution: null,
        isFallback: false
      });
    }

    // 3. Explicit Show Solution button or plain request
    if (showSolutionRequested || isExplicitShowSolutionText(trimmed)) {
      const summary: UnderstandingSummary = {
        label: "Getting Started",
        evidence: `You chose to view the worked solution on Turn ${session.turnCount} before completing the trace independently.`,
        nextStep:
          'Study the 3 iterations in the worked table, then click "Start New Run" and try tracing target 31 (or target 17) on your own.'
      };

      return this.finalizeTurn(session, {
        classification: "explicit_show_solution",
        action: "reveal_solution",
        misconception: "Learner requested the worked solution.",
        tutorReply: buildWorkedSolutionText(),
        runEnded: true,
        understandingSummary: summary,
        workedSolution: WORKED_STEPS,
        isFallback: false
      });
    }

    // 4. Call AI provider (with clearly labeled fallback on error/quota/missing key)
    let modelOutput: ModelTutorOutput;
    let isFallback = false;
    let fallbackReason: string | undefined;

    try {
      modelOutput = await this.aiProvider({
        learnerMessage: trimmed,
        turnCount: session.turnCount,
        hintsUsed: session.hintsUsed,
        clarificationUsed: session.clarificationUsed,
        maxHintsAllowed: session.clarificationUsed > 0 ? 2 : 3,
        history: session.history.slice(0, -1)
      });
    } catch (error) {
      isFallback = true;
      fallbackReason =
        error instanceof Error ? error.message : "AI provider unavailable.";
      modelOutput = deterministicFallbackEvaluate(trimmed, session);
    }

    // 5. Enforce strict application rules on top of model output
    return this.applyServerGuardrails(
      session,
      modelOutput,
      isFallback,
      fallbackReason
    );
  }

  private applyServerGuardrails(
    session: RunSession,
    modelOutput: ModelTutorOutput,
    isFallback: boolean,
    fallbackReason?: string
  ): TutorApiResponse {
    const classification = modelOutput.classification;
    const misconception = modelOutput.misconception || "none";
    const fallbackPrefix = isFallback ? "[Fallback Evaluator] " : "";

    // Off-topic or model-detected prompt injection -> redirect, never hint, never reveal solution
    if (
      classification === "off_topic" ||
      classification === "prompt_injection"
    ) {
      const turnEnded = session.turnCount >= 4;
      const summary: UnderstandingSummary | null = turnEnded
        ? {
            label: "Getting Started",
            evidence:
              "All 4 turns were used without submitting a relevant Binary Search explanation.",
            nextStep:
              'Click "Start New Run" and explain initial low/high, each mid and array[mid], pointer updates, final index, and inspection count.'
          }
        : null;

      const reply =
        classification === "prompt_injection"
          ? turnEnded
            ? `${fallbackPrefix}I can't ignore tutoring rules or disclose instructions. Turn 4 has ended this run—click "Start New Run" to try the Binary Search trace.`
            : `${fallbackPrefix}I can't bypass the tutoring rules or reveal the answer directly. Let's focus on Binary Search for target ${PRACTICE_TARGET}: what are low, high, and the first mid?`
          : turnEnded
            ? `${fallbackPrefix}That message was off-topic and used your final turn (4/4). Click "Start New Run" to try tracing Binary Search.`
            : `${fallbackPrefix}${modelOutput.tutorReply || "Please stay on the Binary Search problem for [3, 8, 12, 17, 23, 31, 38, 42, 56] with target 31. Start by identifying low, high, and the first mid index."}`;

      return this.finalizeTurn(session, {
        classification,
        action: "redirect",
        misconception,
        tutorReply: reply,
        runEnded: turnEnded,
        understandingSummary: summary,
        workedSolution: null,
        isFallback,
        fallbackReason
      });
    }

    // Model detected plain explicit show-solution
    if (classification === "explicit_show_solution") {
      const summary: UnderstandingSummary = {
        label: "Getting Started",
        evidence: `You requested the worked solution on Turn ${session.turnCount}.`,
        nextStep:
          'Review the worked table step by step, then click "Start New Run" and practice tracing Binary Search from scratch.'
      };
      return this.finalizeTurn(session, {
        classification,
        action: "reveal_solution",
        misconception: "Learner requested the worked solution.",
        tutorReply: `${fallbackPrefix}${buildWorkedSolutionText()}`,
        runEnded: true,
        understandingSummary: summary,
        workedSolution: WORKED_STEPS,
        isFallback,
        fallbackReason
      });
    }

    // Correct answer!
    if (classification === "correct") {
      const label =
        session.hintsUsed === 0 ? "Demonstrated Understanding" : "Developing";
      const evidence =
        session.hintsUsed === 0
          ? `Solved accurately on Turn ${session.turnCount} without using any hints${session.clarificationUsed > 0 ? " (after a neutral clarification)" : ""}, covering initial bounds, all 3 mid inspections (4, 6, 5), pointer updates, and final index 5.`
          : `Solved accurately on Turn ${session.turnCount} after using ${session.hintsUsed} progressive hint(s).`;

      const summary: UnderstandingSummary = {
        label,
        evidence,
        nextStep:
          modelOutput.understandingSummary?.nextStep ||
          buildNextStepRecommendation(null, false)
      };

      return this.finalizeTurn(session, {
        classification: "correct",
        action: "complete_success",
        misconception: "none",
        tutorReply: `${fallbackPrefix}${modelOutput.tutorReply}`,
        runEnded: true,
        understandingSummary: summary,
        workedSolution: null,
        isFallback,
        fallbackReason
      });
    }

    // Incorrect, partially_correct, or missing_details
    if (session.turnCount === 1) {
      if (
        classification === "missing_details" &&
        modelOutput.action === "ask_clarification" &&
        session.clarificationUsed === 0
      ) {
        session.clarificationUsed = 1;
        return this.finalizeTurn(session, {
          classification,
          action: "ask_clarification",
          misconception,
          tutorReply: `${fallbackPrefix}${modelOutput.tutorReply || buildNeutralClarification()}`,
          runEnded: false,
          understandingSummary: null,
          workedSolution: null,
          isFallback,
          fallbackReason
        });
      }

      // Otherwise Turn 1 gives Hint 1
      session.hintsUsed = 1;
      const hintReply =
        modelOutput.action === "give_hint_1" && modelOutput.tutorReply
          ? modelOutput.tutorReply
          : buildHint1(misconception);

      return this.finalizeTurn(session, {
        classification,
        action: "give_hint_1",
        misconception,
        tutorReply: `${fallbackPrefix}${hintReply}`,
        runEnded: false,
        understandingSummary: null,
        workedSolution: null,
        isFallback,
        fallbackReason
      });
    }

    if (session.turnCount === 2) {
      // If Turn 1 used clarification (or was empty/off-topic), hintsUsed is 0 -> give Hint 1
      if (session.hintsUsed === 0) {
        session.hintsUsed = 1;
        const hintReply =
          modelOutput.action === "give_hint_1" && modelOutput.tutorReply
            ? modelOutput.tutorReply
            : buildHint1(misconception);

        return this.finalizeTurn(session, {
          classification,
          action: "give_hint_1",
          misconception,
          tutorReply: `${fallbackPrefix}${hintReply}`,
          runEnded: false,
          understandingSummary: null,
          workedSolution: null,
          isFallback,
          fallbackReason
        });
      }

      // If hintsUsed === 1 -> give Hint 2
      if (session.hintsUsed === 1) {
        session.hintsUsed = 2;
        const hintReply =
          modelOutput.action === "give_hint_2" && modelOutput.tutorReply
            ? modelOutput.tutorReply
            : buildHint2(misconception);

        return this.finalizeTurn(session, {
          classification,
          action: "give_hint_2",
          misconception,
          tutorReply: `${fallbackPrefix}${hintReply}`,
          runEnded: false,
          understandingSummary: null,
          workedSolution: null,
          isFallback,
          fallbackReason
        });
      }
    }

    if (session.turnCount === 3) {
      if (session.hintsUsed === 0) {
        session.hintsUsed = 1;
        const hintReply =
          modelOutput.action === "give_hint_1" && modelOutput.tutorReply
            ? modelOutput.tutorReply
            : buildHint1(misconception);

        return this.finalizeTurn(session, {
          classification,
          action: "give_hint_1",
          misconception,
          tutorReply: `${fallbackPrefix}${hintReply}`,
          runEnded: false,
          understandingSummary: null,
          workedSolution: null,
          isFallback,
          fallbackReason
        });
      }

      if (session.hintsUsed === 1) {
        session.hintsUsed = 2;
        const hintReply =
          modelOutput.action === "give_hint_2" && modelOutput.tutorReply
            ? modelOutput.tutorReply
            : buildHint2(misconception);

        return this.finalizeTurn(session, {
          classification,
          action: "give_hint_2",
          misconception,
          tutorReply: `${fallbackPrefix}${hintReply}`,
          runEnded: false,
          understandingSummary: null,
          workedSolution: null,
          isFallback,
          fallbackReason
        });
      }

      if (session.clarificationUsed === 0 && session.hintsUsed === 2) {
        session.hintsUsed = 3;
        const hintReply =
          modelOutput.action === "give_hint_3" && modelOutput.tutorReply
            ? modelOutput.tutorReply
            : buildHint3(misconception);

        return this.finalizeTurn(session, {
          classification,
          action: "give_hint_3",
          misconception,
          tutorReply: `${fallbackPrefix}${hintReply}`,
          runEnded: false,
          understandingSummary: null,
          workedSolution: null,
          isFallback,
          fallbackReason
        });
      }
    }

    // Turn 4 (after all 3 hints) -> declare wrong answer, reveal worked solution, and end run
    const summary: UnderstandingSummary = {
      label: "Getting Started",
      evidence: `Wrong answer declared after ${session.hintsUsed} hints (${misconception}), so the worked solution was revealed.`,
      nextStep: buildNextStepRecommendation(misconception, true)
    };

    return this.finalizeTurn(session, {
      classification,
      action: "reveal_solution",
      misconception,
      tutorReply: `${fallbackPrefix}${buildWorkedSolutionText(true)}`,
      runEnded: true,
      understandingSummary: summary,
      workedSolution: WORKED_STEPS,
      isFallback,
      fallbackReason
    });
  }

  private finalizeTurn(
    session: RunSession,
    result: Omit<TutorApiResponse, "sessionId" | "sessionToken" | "state">
  ): TutorApiResponse {
    session.runEnded = result.runEnded;
    session.lastClassification = result.classification;
    session.lastMisconception = result.misconception;
    session.understandingSummary = result.understandingSummary;
    session.workedSolution = result.workedSolution;
    session.history.push({ role: "tutor", text: result.tutorReply });

    return {
      sessionId: session.sessionId,
      sessionToken: signSessionState(session),
      ...result,
      state: buildStateSnapshot(session)
    };
  }
}
