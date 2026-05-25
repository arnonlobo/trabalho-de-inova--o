const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = Number(process.env.PORT || 3000);
const ROOT = __dirname;
const DB_PATH = path.join(ROOT, 'db.json');

const MIME_TYPES = {
    '.html': 'text/html; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.js': 'application/javascript; charset=utf-8',
    '.json': 'application/json; charset=utf-8'
};

const server = http.createServer(async (req, res) => {
    try {
        const url = new URL(req.url, `http://${req.headers.host}`);

        if (url.pathname === '/api/health') {
            return sendJson(res, { ok: true });
        }

        if (url.pathname === '/api/items' && req.method === 'GET') {
            return sendJson(res, readItems());
        }

        if (url.pathname === '/api/items/bootstrap' && req.method === 'POST') {
            const current = readItems();
            if (current.length) return sendJson(res, current);

            const body = await readBody(req);
            const items = Array.isArray(body.items) ? body.items : [];
            writeItems(items);
            return sendJson(res, items, 201);
        }

        const itemMatch = url.pathname.match(/^\/api\/items\/([^/]+)$/);
        if (itemMatch && req.method === 'PUT') {
            const id = decodeURIComponent(itemMatch[1]);
            const body = await readBody(req);
            const items = readItems();
            const index = items.findIndex((item) => item.id === id);
            const saved = sanitizeItem({ ...(index >= 0 ? items[index] : {}), ...body, id });

            if (index >= 0) {
                items[index] = saved;
            } else {
                items.push(saved);
            }

            writeItems(items);
            return sendJson(res, saved);
        }

        if (req.method !== 'GET') {
            return sendJson(res, { error: 'Método não permitido' }, 405);
        }

        return serveStatic(url.pathname, res);
    } catch (error) {
        return sendJson(res, { error: error.message || 'Erro interno' }, 500);
    }
});

server.listen(PORT, () => {
    console.log(`Painel rodando em http://localhost:${PORT}`);
});

function serveStatic(requestPath, res) {
    const cleanPath = requestPath === '/' ? '/painel_videomonitoramento_completo.html' : decodeURIComponent(requestPath);
    const filePath = path.normalize(path.join(ROOT, cleanPath));

    if (!filePath.startsWith(ROOT)) {
        return sendJson(res, { error: 'Caminho inválido' }, 400);
    }

    fs.readFile(filePath, (error, data) => {
        if (error) {
            res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
            res.end('Arquivo não encontrado');
            return;
        }

        const contentType = MIME_TYPES[path.extname(filePath).toLowerCase()] || 'application/octet-stream';
        res.writeHead(200, {
            'Content-Type': contentType,
            'Cache-Control': 'no-store'
        });
        res.end(data);
    });
}

function readItems() {
    if (!fs.existsSync(DB_PATH)) return [];
    const raw = fs.readFileSync(DB_PATH, 'utf8');
    if (!raw.trim()) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed.items) ? parsed.items : [];
}

function writeItems(items) {
    const payload = {
        updatedAt: new Date().toISOString(),
        items: items.map(sanitizeItem)
    };
    fs.writeFileSync(DB_PATH, JSON.stringify(payload, null, 2), 'utf8');
}

function sanitizeItem(item) {
    return {
        id: stringValue(item.id),
        section: stringValue(item.section || 'forum'),
        address: stringValue(item.address),
        latitude: stringValue(item.latitude),
        longitude: stringValue(item.longitude),
        type: stringValue(item.type),
        streetViewUrl: stringValue(item.streetViewUrl),
        justification: stringValue(item.justification),
        editedBy: stringValue(item.editedBy),
        checkedOk: Boolean(item.checkedOk),
        checkedBy: stringValue(item.checkedBy),
        updatedAt: stringValue(item.updatedAt || new Date().toISOString())
    };
}

function stringValue(value) {
    return value == null ? '' : String(value);
}

function sendJson(res, data, status = 200) {
    res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify(data));
}

function readBody(req) {
    return new Promise((resolve, reject) => {
        let body = '';
        req.setEncoding('utf8');
        req.on('data', (chunk) => {
            body += chunk;
            if (body.length > 2_000_000) {
                reject(new Error('Payload muito grande'));
                req.destroy();
            }
        });
        req.on('end', () => {
            try {
                resolve(body ? JSON.parse(body) : {});
            } catch (error) {
                reject(new Error('JSON inválido'));
            }
        });
        req.on('error', reject);
    });
}
