const express = require("express");

const app = express();
const PORT = Number(process.env.PORT || 3000);
const SERVER_ID = process.env.SERVER_ID || "backend";

app.get("/", (_req, res) => {
  res.json({
    server: SERVER_ID,
    message: "Load balancer backend response"
  });
});

app.listen(PORT, "0.0.0.0", () => {
  console.log(`${SERVER_ID} started on ${PORT}`);
});
