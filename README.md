# VaultX

A MERN prototype for storing passwords and documents **encrypted in the browser**, organised in folders.
The server and database only ever see ciphertext.

## Stack
- **MongoDB + Mongoose**: users, folders, encrypted password entries, document records
- **Express (Node)**: REST API, JWT auth, file uploads (multer)
- **Amazon S3**: stores the encrypted files (AWS SDK v3)
- **React (Vite)**: UI and all cryptography (Web Crypto API)

## Run it
Requirements: Node 18+ and MongoDB running locally (or an Atlas URI in `server/.env`).

```bash
npm run install:all
npm run dev
```
- Client: http://localhost:5173
- API: http://localhost:5000

Set a long random `JWT_SECRET` and your S3 details in `server/.env` first (see below).

## Amazon S3 setup
1. **Create a bucket** in the AWS console and keep **Block all public access** turned ON.
2. **Create an IAM user** with only this policy (replace `YOUR_BUCKET`):
   ```json
   {
     "Version": "2012-10-17",
     "Statement": [
       { "Effect": "Allow", "Action": ["s3:PutObject", "s3:GetObject", "s3:DeleteObject"], "Resource": "arn:aws:s3:::YOUR_BUCKET/*" },
       { "Effect": "Allow", "Action": "s3:ListBucket", "Resource": "arn:aws:s3:::YOUR_BUCKET" }
     ]
   }
   ```
3. Create an access key for that user and fill `server/.env`:
   `AWS_REGION`, `S3_BUCKET`, `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`.
4. Run `npm run install:all` again (it adds `@aws-sdk/client-s3`), then `npm run dev`.
   The server logs whether the bucket is reachable at startup.

No bucket CORS rule is needed: the browser talks only to the VaultX API, which talks to S3.
When deployed on AWS (EC2, ECS, Lambda), use an IAM role instead of access keys and leave the key variables out.
For local testing without AWS you can point `S3_ENDPOINT` at MinIO.

> **Upgrading from an earlier version?** The storage format changed (folders in v0.2, S3 in v0.3). Start fresh:
> `mongosh vaultx --eval "db.dropDatabase()"`. Files saved on local disk are not migrated.

## Features
- **Passwords**: pick a website from a list of common ones, or choose *Others* and type the name.
- **Folders**: separate folder trees for Passwords and Documents, with breadcrumbs, nested folders and *Move to…*.
- **Extra passwords**: lock any folder, password entry or file with its own extra password.

## How the security works
Keys form a tree:

```
master key (from email + master password, PBKDF2)
  └─ folder key   (random, wrapped by the parent key)
       └─ item key (random per password entry or file, wrapped by the folder key)
```
- Everything is AES-256-GCM encrypted in the browser. Names, notes, file contents and file names are all ciphertext.
- An **extra password** adds one more wrapping layer around a folder or item key (key derived with PBKDF2 and a random salt).
  Locking a **folder** protects everything inside it, including subfolders, because their keys sit under the folder key.
  Without the extra password the contents can't be decrypted, even by someone who knows the master password.
- Moving an item re-wraps its key for the new folder. It never needs the item's extra password.
- Refreshing the page or **Lock vault** discards all keys.

## Prototype limitations
- **No recovery** for the master password or any extra password.
- A lock hides *contents*. A locked item's or folder's name, and the fact it exists, stay visible in its parent folder. Locks don't stop deletion.
- The server can still see the folder structure, item counts, timestamps and ciphertext sizes.
- Salt for the master key is derived from the email. Production should use a random per-user salt and Argon2.
- No rate limiting, email verification or HTTPS. Add `helmet`, `express-rate-limit` and TLS.
- Files pass through the API server (buffered in memory, 15 MB cap) on their way to S3. For larger files, switch to presigned URLs and chunked encryption.
- S3 receives only ciphertext, and also applies its own server-side encryption (SSE-S3). Object keys, sizes and timestamps are visible to AWS.
- Folders can't be moved (only items can). A folder must be empty to delete.

## Structure
```
server/  index.js, s3.js, models/ (User, Folder, VaultItem, Document), routes/, middleware/auth.js
client/  src/crypto.js (keys + encryption), vault.js (locks, moving), api.js,
         components/ (Auth, Explorer, Passwords, Documents, Ask)
```
