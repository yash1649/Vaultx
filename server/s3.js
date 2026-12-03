const { S3Client } = require("@aws-sdk/client-s3");

const BUCKET = process.env.S3_BUCKET;

// Credentials come from the standard AWS sources: AWS_ACCESS_KEY_ID / AWS_SECRET_ACCESS_KEY
// in .env, or an IAM role when deployed on AWS. Set S3_ENDPOINT only for S3-compatible
// services such as MinIO.
const s3 = new S3Client({
  region: process.env.AWS_REGION,
  ...(process.env.S3_ENDPOINT ? { endpoint: process.env.S3_ENDPOINT, forcePathStyle: true } : {}),
});

module.exports = { s3, BUCKET };
