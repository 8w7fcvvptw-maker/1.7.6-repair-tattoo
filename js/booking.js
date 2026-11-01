export const VK_MESSAGES_URL = 'https://vk.com/im?sel=-238183715';
export const TELEGRAM_CONTACT_URL = 'https://t.me/Anj_lika_S';
const SERVICES = { tattoo: 'Татуировка', sketch: 'Разработка эскиза', coverup: 'Перекрытие', correction: 'Коррекция' };

export function buildBookingMessage(data) {
  return ['Здравствуйте! Хочу записаться на тату.', `Имя: ${data.name}`, `Телефон: ${data.phone}`,
    `Услуга: ${SERVICES[data.service]}`, data.date ? `Желаемая дата: ${data.date}` : '',
    data.message ? `Комментарий: ${data.message}` : '', 'Пришла/пришёл с сайта.'].filter(Boolean).join('\n');
}

// VK is a manual handoff. This controller never calls /api/send or a messenger API.
export function initBooking({ document, window, validateForm }) {
  const el = id => document.getElementById(id);
  const form = el('booking-form');
  const submit = el('submit-btn');
  const handoff = el('booking-handoff');
  const preview = el('booking-handoff-preview');
  const status = el('booking-status');
  const copyStatus = el('booking-handoff-copy');
  const copyButton = el('booking-handoff-btn');
  let revision = 0;
  let copying = false;
  let prepared = false;
  const read = () => ({ name: el('name').value.trim(), phone: el('phone').value.trim(),
    service: el('service').value, date: el('date').value, message: el('message').value.trim() });

  function invalidate() {
    revision++;
    prepared = false;
    handoff.classList.remove('show');
    handoff.hidden = true;
    preview.value = '';
    copyStatus.textContent = '';
    status.textContent = 'Данные изменены. Подготовьте сообщение заново; ничего не отправлено.';
  }
  form.addEventListener('input', invalidate);
  form.addEventListener('change', invalidate);

  form.addEventListener('submit', event => {
    event.preventDefault();
    if (!validateForm()) return;
    // Check consent independently: no prepared text after a revoked checkbox.
    if (!el('consent').checked || el('website').value) {
      invalidate();
      status.textContent = 'Проверьте согласие и поля формы. Сообщение не подготовлено.';
      return;
    }
    preview.value = buildBookingMessage(read());
    el('booking-handoff-vk').href = VK_MESSAGES_URL;
    el('booking-handoff-telegram').href = TELEGRAM_CONTACT_URL;
    handoff.hidden = false;
    handoff.classList.add('show');
    prepared = true;
    status.textContent = 'Сообщение подготовлено, но не отправлено. Скопируйте текст и откройте VK. Запись подтвердит мастер в переписке.';
    // Repeated preparation has no external side effect and keeps the same text.
    handoff.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'center' });
    preview.focus();
  });

  copyButton.addEventListener('click', async () => {
    if (copying || !prepared) return;
    copying = true;
    copyButton.disabled = true;
    const startedRevision = revision;
    const text = preview.value;
    let copied = false;
    try {
      try { await window.navigator.clipboard.writeText(text); copied = true; } catch {
        // Do not select or copy a new draft after the old request loses focus.
        if (revision !== startedRevision || !prepared) return;
        preview.focus(); preview.select();
        try { copied = document.execCommand('copy'); } catch { /* manual copy remains available */ }
      }
      if (revision !== startedRevision || !prepared) return;
      copyStatus.textContent = copied
        ? 'Текст скопирован. Откройте VK, вставьте текст и нажмите «Отправить». Сам сайт сообщение не отправляет.'
        : 'Автокопирование недоступно. Выделите текст выше и скопируйте вручную; затем откройте VK.';
    } finally {
      copying = false;
      copyButton.disabled = false;
    }
  });

  for (const id of ['booking-handoff-vk', 'booking-handoff-telegram']) {
    el(id).addEventListener('click', event => {
      if (!prepared || !el('consent').checked) { event.preventDefault(); return; }
      status.textContent = 'Откройте диалог, вставьте текст и отправьте вручную. Сайт не может проверить отправку; запись подтвердит мастер.';
      // Ordinary anchors keep navigation in the user gesture; no popup timers.
    });
  }
  submit.textContent = 'Подготовить для VK';
  // The HTML button starts disabled: failed modules must not fall back to a
  // native GET form submission that would place personal data in the URL.
  submit.disabled = false;
}
