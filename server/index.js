require("dotenv").config();
const express = require("express");
const cors = require("cors");
const mongoose = require("mongoose");

const app = express();
app.use(cors({ origin: process.env.CLIENT_ORIGIN || "http://localhost:5173" }));
app.use(express.json({ limit: "1mb" }));

app.get("/api/health", (_req, res) => res.json({ ok: true }));
app.use("/api/auth", require("./routes/auth"));
app.use("/api/folders", require("./routes/folders"));
app.use("/api/passwords", require("./routes/passwords"));
app.use("/api/documents", require("./routes/documents"));
app.use("/api/secrets", require("./routes/secrets"));

app.use((err, _req, res, _next) => {
  console.error(err);
  const status = err.status || (err.code === "LIMIT_FILE_SIZE" ? 413 : err.name === "CastError" ? 400 : 500);
  res.status(status).json({ error: err.message || "Server error" });
});

for (const name of ["MONGO_URI", "JWT_SECRET", "AWS_REGION", "S3_BUCKET"]) {
  if (!process.env[name]) {
    console.error(`Missing ${name} in server/.env`);
    process.exit(1);
  }
}

const PORT = process.env.PORT || 5000;
mongoose
  .connect(process.env.MONGO_URI)
  .then(() => {
    console.log("MongoDB connected");
    const { HeadBucketCommand } = require("@aws-sdk/client-s3");
    const { s3, BUCKET } = require("./s3");
    s3.send(new HeadBucketCommand({ Bucket: BUCKET }))
      .then(() => console.log(`S3 bucket "${BUCKET}" reachable`))
      .catch((e) => console.warn(`Can't reach S3 bucket "${BUCKET}": ${e.name}. Check .env and the IAM policy.`));
    app.listen(PORT, () => console.log(`VaultX API on http://localhost:${PORT}`));
  })
  .catch((e) => {
    console.error("MongoDB connection failed:", e.message);
    process.exit(1);
  });
