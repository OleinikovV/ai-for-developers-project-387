// Проверка одновременных запросов на запущенном проекте: 20 гостей разом
// занимают один и тот же слот. Принята должна быть ровно одна запись.
// Внимание: успешная запись остаётся в локальной базе.
const api = `${process.env.API_PROXY_TARGET ?? 'http://localhost:8081'}/api`;
const get = async (path) => {
  const response = await fetch(api + path);
  if (!response.ok) throw new Error(`${path}: ${response.status}`);
  return response.json();
};

const { slug } = await get('/calendar');
const [eventType] = await get(`/calendars/${slug}/event-types`);
const { days } = await get(`/calendars/${slug}/event-types/${eventType.id}/slots`);
const slot = days.flatMap((day) => day.slots).at(0);
if (!slot) throw new Error('Нет свободных слотов для проверки.');

const statuses = await Promise.all(
  Array.from({ length: 20 }, async (_, i) => {
    const response = await fetch(`${api}/calendars/${slug}/bookings`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        eventTypeId: eventType.id,
        startsAt: slot.startsAt,
        guestName: `Гонка ${i}`,
        guestEmail: `race${i}@example.com`,
      }),
    });
    return response.status;
  }),
);

const count = (status) => statuses.filter((s) => s === status).length;
console.log(`Слот ${slot.startsAt}: принято ${count(201)}, отклонено (409) ${count(409)} из ${statuses.length}.`);
if (count(201) !== 1 || count(409) !== statuses.length - 1) {
  console.error('Ошибка, статусы ответов:', statuses.join(' '));
  process.exit(1);
}
