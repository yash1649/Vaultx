const { S3Client } = require("@aws-sdk/client-s3");

const BUCKET = process.env.S3_BUCKET;


const s3 = new S3Client({
  region: process.env.AWS_REGION,
  ...(process.env.S3_ENDPOINT ? { endpoint: process.env.S3_ENDPOINT, forcePathStyle: true } : {}),
});

module.exports = { s3, BUCKET };
