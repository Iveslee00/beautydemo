/**
 * Cloudinary 批次上傳腳本
 * 用法：
 *   1. 填入下方 CLOUD_NAME / API_KEY / API_SECRET
 *   2. node upload.js
 *   3. 完成後會自動更新 index.html，並輸出 url-map.json
 */

const fs   = require('fs');
const path = require('path');
const https = require('https');
const crypto = require('crypto');

// ── 請填入你的 Cloudinary 帳號資訊 ──────────────────────────────
const CLOUD_NAME = 'YOUR_CLOUD_NAME';   // e.g. 'mycompany'
const API_KEY    = 'YOUR_API_KEY';      // e.g. '123456789012345'
const API_SECRET = 'YOUR_API_SECRET';  // e.g. 'abcdefgh_XXXXX'
// ────────────────────────────────────────────────────────────────

const IMAGES_DIR = path.join(__dirname, 'images');
const HTML_FILE  = path.join(__dirname, 'index.html');
const MAP_FILE   = path.join(__dirname, 'url-map.json');
const FOLDER     = 'el-520';  // Cloudinary 資料夾名稱（可自訂）

// 產生 Cloudinary 簽名
function sign(params, secret) {
  const str = Object.keys(params).sort()
    .map(k => `${k}=${params[k]}`).join('&') + secret;
  return crypto.createHash('sha1').update(str).digest('hex');
}

// 上傳單張圖片（multipart/form-data）
function uploadImage(filePath) {
  return new Promise((resolve, reject) => {
    const timestamp = Math.floor(Date.now() / 1000).toString();
    const params = { folder: FOLDER, timestamp };
    const signature = sign(params, API_SECRET);

    const fileBuffer = fs.readFileSync(filePath);
    const filename   = path.basename(filePath);
    const boundary   = '----FormBoundary' + Math.random().toString(36).slice(2);

    const parts = [
      { name: 'file',      value: fileBuffer, filename },
      { name: 'folder',    value: FOLDER },
      { name: 'timestamp', value: timestamp },
      { name: 'api_key',   value: API_KEY },
      { name: 'signature', value: signature },
    ];

    let body = Buffer.alloc(0);
    for (const p of parts) {
      const isFile = Buffer.isBuffer(p.value);
      const header = `--${boundary}\r\nContent-Disposition: form-data; name="${p.name}"${isFile ? `; filename="${p.filename}"` : ''}\r\n${isFile ? 'Content-Type: application/octet-stream\r\n' : ''}\r\n`;
      body = Buffer.concat([body, Buffer.from(header), Buffer.isBuffer(p.value) ? p.value : Buffer.from(p.value), Buffer.from('\r\n')]);
    }
    body = Buffer.concat([body, Buffer.from(`--${boundary}--\r\n`)]);

    const req = https.request({
      hostname: 'api.cloudinary.com',
      path: `/v1_1/${CLOUD_NAME}/image/upload`,
      method: 'POST',
      headers: {
        'Content-Type': `multipart/form-data; boundary=${boundary}`,
        'Content-Length': body.length,
      }
    }, res => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => {
        try {
          const json = JSON.parse(data);
          if (json.secure_url) resolve(json.secure_url);
          else reject(new Error(json.error?.message || data));
        } catch (e) { reject(e); }
      });
    });
    req.on('error', reject);
    req.write(body);
    req.end();
  });
}

async function main() {
  if (CLOUD_NAME === 'YOUR_CLOUD_NAME') {
    console.error('❌ 請先填入 CLOUD_NAME / API_KEY / API_SECRET，再執行腳本。');
    process.exit(1);
  }

  const files = fs.readdirSync(IMAGES_DIR)
    .filter(f => /\.(jpe?g|png|gif|webp)$/i.test(f));

  console.log(`📂 找到 ${files.length} 張圖片，開始上傳到 Cloudinary...\n`);

  const urlMap = {};
  for (const file of files) {
    const filePath = path.join(IMAGES_DIR, file);
    process.stdout.write(`⬆️  上傳 ${file} ... `);
    try {
      const url = await uploadImage(filePath);
      urlMap[file] = url;
      console.log(`✅ ${url}`);
    } catch (err) {
      console.log(`❌ 失敗：${err.message}`);
    }
  }

  // 儲存 url-map.json
  fs.writeFileSync(MAP_FILE, JSON.stringify(urlMap, null, 2), 'utf-8');
  console.log(`\n📄 URL 對照表已儲存至 url-map.json`);

  // 自動更新 index.html
  let html = fs.readFileSync(HTML_FILE, 'utf-8');
  let replaced = 0;
  for (const [filename, cdnUrl] of Object.entries(urlMap)) {
    const local = `images/${filename}`;
    const regex = new RegExp(local.replace('.', '\\.'), 'g');
    const before = html;
    html = html.replace(regex, cdnUrl);
    if (html !== before) replaced++;
  }
  fs.writeFileSync(HTML_FILE, html, 'utf-8');
  console.log(`✏️  index.html 已更新 ${replaced} 個圖片路徑 → Cloudinary CDN URL\n`);
  console.log('🎉 完成！');
}

main().catch(err => { console.error(err); process.exit(1); });
