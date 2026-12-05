import { createApp } from "./src/createApp.js";

const port = Number(process.env.PORT || 3000);
const host = process.env.HOST || "0.0.0.0";
const app = createApp();

app.listen(port, host, () => {
  console.log(`Verity AI server running at http://localhost:${port}`);
});
