import { createHmac, timingSafeEqual } from 'node:crypto';

const SERVICES = { tattoo: 'Татуировка', coverup: 'Перекрытие', correction: 'Коррекция', sketch: 'Разработка эскиза' };
const MAX_BYTES = 12_000;
const RECEIPT_TTL = 10 * 60 * 1000;
const forbiddenControls = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/;

function validate(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return 'Ожидается JSON-объект.';
  if (typeof body.name !== 'string' || body.name.trim().length < 2 || body.name.length > 80 ||
      !/^[\p{L}\p{M} .’'\-]+$/u.test(body.name) || !/\p{L}/u.test(body.name)) return 'Имя: от 2 до 80 символов, только буквы, пробелы, точки и дефисы.';
  if (typeof body.phone !== 'string' || body.phone.length > 32 || !/^\+?[\d ()-]+$/.test(body.phone) ||
      !/^\d{10,15}$/.test(body.phone.replace(/\D/g, ''))) return 'Введите корректный телефон: 10–15 цифр.';
  if (typeof body.service !== 'string' || !Object.hasOwn(SERVICES, body.service)) return 'Выберите услугу.';
  if (body.consent !== true) return 'Необходимо согласие на обработку данных.';
  for (const [field, max] of [['message', 2000], ['date', 10], ['website', 200], ['receipt', 200]]) {
    if (body[field] !== undefined && (typeof body[field] !== 'string' || body[field].length > max || forbiddenControls.test(body[field]))) return `Некорректное поле ${field}.`;
  }
  if (body.website) return 'Не удалось проверить форму.';
  if (body.date && (!/^\d{4}-\d{2}-\d{2}$/.test(body.date) ||
      !Number.isFinite(Date.parse(body.date)) || new Date(body.date).toISOString().slice(0, 10) !== body.date)) return 'Некорректная дата.';
  return null;
}

function normalized(body) {
  return { name: body.name.trim(), phone: body.phone.replace(/\D/g, ''), service: body.service,
    date: body.date || '', message: (body.message || '').trim(), consent: true };
}

function signature(data, timestamp, secret) {
  return createHmac('sha256', secret).update(`booking-receipt-v1:${timestamp}:${JSON.stringify(data)}`).digest('hex');
}

function validReceipt(receipt, data, secret, now) {
  if (!receipt) return false;
  const [timestamp, mac, extra] = receipt.split('.');
  if (extra || !/^\d{13}$/.test(timestamp) || !/^[a-f0-9]{64}$/.test(mac || '') ||
      now < Number(timestamp) || now - Number(timestamp) > RECEIPT_TTL) return false;
  return timingSafeEqual(Buffer.from(mac), Buffer.from(signature(data, timestamp, secret)));
}

// No in-memory rate limit: serverless instances do not share reliable state.
// Receipts suppress acknowledged retries only; durable idempotency needs shared storage.
export function createHandler({ fetchImpl = globalThis.fetch, env = process.env, timeoutMs = 6500, now = Date.now } = {}) {
  return async function handler(req, res) {
    res.setHeader('Cache-Control', 'no-store');
    const reject = (status, code, error) => res.status(status).json({ ok: false, code, error });
    if (req.method !== 'POST') {
      res.setHeader('Allow', 'POST');
      return reject(405, 'method', 'Метод не поддерживается.');
    }
    const headers = req.headers || {};
    if (!/^application\/json(?:\s*;|$)/i.test(headers['content-type'] || '')) return reject(415, 'content_type', 'Требуется application/json.');
    if (headers['sec-fetch-site'] === 'cross-site') return reject(403, 'origin', 'Запрос с другого сайта отклонён.');
    if (headers.origin) {
      try {
        const origin = new URL(headers.origin);
        if (!['https:', 'http:'].includes(origin.protocol) || origin.host !== headers.host) return reject(403, 'origin', 'Запрос с другого сайта отклонён.');
      } catch { return reject(403, 'origin', 'Некорректный источник запроса.'); }
    }
    if (Number(headers['content-length']) > MAX_BYTES) return reject(413, 'size', 'Заявка слишком большая.');
    let body;
    try {
      const raw = Buffer.isBuffer(req.body) ? req.body.toString('utf8') : req.body;
      if (typeof raw === 'string' && Buffer.byteLength(raw) > MAX_BYTES) return reject(413, 'size', 'Заявка слишком большая.');
      body = typeof raw === 'string' ? JSON.parse(raw) : raw;
      if (Buffer.byteLength(JSON.stringify(body) || '') > MAX_BYTES) return reject(413, 'size', 'Заявка слишком большая.');
    } catch { return reject(400, 'json', 'Некорректный JSON.'); }
    const error = validate(body);
    if (error) return reject(422, 'validation', error);
    const token = env.TELEGRAM_BOT_TOKEN?.trim();
    const chatId = env.TELEGRAM_CHAT_ID?.trim();
    if (!token || !chatId) return reject(503, 'unavailable', 'Автоматическая отправка временно недоступна.');
    const data = normalized(body);
    if (validReceipt(body.receipt, data, token, now())) return res.status(200).json({ ok: true, delivered: true, duplicate: true, receipt: body.receipt });
    const text = ['Новая заявка на запись', `Имя: ${data.name}`, `Телефон: +${data.phone}`,
      `Услуга: ${SERVICES[data.service]}`, data.date ? `Желаемая дата: ${data.date}` : '',
      data.message ? `Комментарий: ${data.message}` : '', 'Согласие на обработку данных: получено в форме.'].filter(Boolean).join('\n');
    const controller = new AbortController();
    let timer;
    try {
      const result = await Promise.race([
        (async () => {
          const response = await fetchImpl(`https://api.telegram.org/bot${token}/sendMessage`, {
            method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: controller.signal,
            body: JSON.stringify({ chat_id: chatId, text }),
          });
          const payload = await response.json();
          return { httpOk: response.ok, payload };
        })(),
        new Promise((_, rejectTimeout) => { timer = setTimeout(() => { controller.abort(); rejectTimeout(new Error('timeout')); }, timeoutMs); }),
      ]);
      if (result.payload?.ok === false) return reject(502, 'telegram_rejected', 'Сервис доставки отклонил заявку.');
      if (!result.httpOk || result.payload?.ok !== true || !Number.isInteger(result.payload?.result?.message_id)) {
        return reject(502, 'delivery_unknown', 'Не удалось подтвердить доставку. Уточните получение у мастера перед повтором.');
      }
      const timestamp = String(now());
      return res.status(200).json({ ok: true, delivered: true, receipt: `${timestamp}.${signature(data, timestamp, token)}` });
    } catch {
      // Never log fetch errors: their URL can contain the bot token.
      return reject(controller.signal.aborted ? 504 : 502, 'delivery_unknown', 'Не удалось подтвердить доставку. Заявка могла дойти; уточните у мастера перед повторной отправкой.');
    } finally { clearTimeout(timer); }
  };
}

export default createHandler();
