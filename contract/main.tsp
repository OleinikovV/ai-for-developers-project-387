import "@typespec/http";
import "@typespec/openapi";

using TypeSpec.Http;
using TypeSpec.OpenAPI;

/**
 * API календаря звонков. Этот файл — источник истины: из него генерируются
 * openapi.yaml и клиент фронтенда, а тесты бэкенда сверяют с ним ответы.
 * Требования и принятые отступления от них (в том числе вход владельца по
 * паролю) — в docs/spec.md.
 *
 * Правила записи:
 * - окно записи — 14 календарных дней начиная с сегодняшнего, оно сдвигается
 *   вместе с текущей датой;
 * - часы работы владельца 09:00–18:00 по его часовому поясу (по умолчанию
 *   Europe/Moscow), все дни открыты, пока их не закрыло правило доступности;
 * - старты слотов идут с шагом 30 минут от 09:00;
 * - длительность слота равна длительности типа встречи, и встреча целиком
 *   помещается в часы работы;
 * - минимальный срок записи — 2 часа: слот, до старта которого меньше, не
 *   предлагается и не принимается; ровно за 2 часа записаться можно;
 * - интервалы полуоткрытые [start, end): пересечения, даже частичные и между
 *   разными типами, запрещены, а следующая встреча может начаться в момент
 *   окончания предыдущей;
 * - правила действуют и для одновременных запросов: из двух пересекающихся
 *   записей принимается одна, вторая получает 409.
 *
 * Все моменты времени передаются в UTC в формате RFC 3339.
 */
@service(#{ title: "Календарь звонков" })
namespace CallCalendar;

// ---------- Модели ----------

/** Календарь владельца и правила расчёта слотов. */
model CalendarProfile {
  /** Часть публичной ссылки /book/{slug}. */
  slug: string;

  name: string;

  /** Часовой пояс IANA, в котором заданы часы работы. */
  timeZone: string;

  /** Начало рабочего дня, ЧЧ:ММ. */
  workdayStartsAt: string;

  /** Конец рабочего дня, ЧЧ:ММ. */
  workdayEndsAt: string;

  /** Шаг между доступными стартами, минуты. */
  slotStepMinutes: int32;

  /** Сколько календарных дней открыто для записи, считая сегодня. */
  bookingWindowDays: int32;
}

/** Тип встречи, доступный гостю. */
model EventType {
  id: int32;
  title: string;
  description: string;

  /** Длительность встречи и слота, минуты. */
  durationMinutes: int32;

  /** Основной тип встречи: на него ведёт быстрая запись с главной страницы. */
  primary: boolean;
}

/** Тип встречи в кабинете владельца. */
model OwnerEventType {
  id: int32;
  title: string;
  description: string;
  durationMinutes: int32;

  /** Скрытые типы не показываются гостям. */
  active: boolean;

  /**
   * Основной тип встречи ровно один среди активных типов владельца:
   * его нельзя скрыть, пока основным не отмечен другой тип.
   */
  primary: boolean;
}

model EventTypeInput {
  @minLength(1)
  @maxLength(120)
  title: string;

  @minLength(1)
  @maxLength(2000)
  description: string;

  /** Кратна 5 минутам. */
  @minValue(5)
  @maxValue(540)
  durationMinutes: int32;

  active?: boolean = true;
}

model Slot {
  startsAt: utcDateTime;
  endsAt: utcDateTime;
}

/** Ближайший свободный слот для быстрой записи. */
model NearestSlot {
  timeZone: string;

  /** Нет, если в окне записи свободного времени не осталось. */
  slot?: Slot;
}

model SlotDay {
  /** Дата по часам владельца. */
  date: plainDate;

  slots: Slot[];
}

model SlotCalendar {
  timeZone: string;
  durationMinutes: int32;

  /** Все дни окна записи по порядку, в том числе без свободных слотов. */
  days: SlotDay[];
}

model BookingInput {
  eventTypeId: int32;

  /** Значение startsAt из списка свободных слотов. */
  startsAt: utcDateTime;

  @minLength(1)
  @maxLength(120)
  guestName: string;

  @format("email")
  @maxLength(180)
  guestEmail: string;
}

model BookingConfirmation {
  id: int32;
  eventTypeTitle: string;
  startsAt: utcDateTime;
  endsAt: utcDateTime;
  guestName: string;
}

model OwnerBooking {
  id: int32;
  eventTypeTitle: string;
  startsAt: utcDateTime;
  endsAt: utcDateTime;
  guestName: string;
  guestEmail: string;
}

model LoginInput {
  email: string;
  password: string;
}

model Me {
  email: string;
  name: string;
  slug: string;
  timeZone: string;
}

/** day — закрыть дни, interval — закрыть время в эти дни, weekly — повтор по дню недели. */
enum RuleType {
  day,
  interval,
  weekly,
}

model AvailabilityRule {
  id: int32;

  /** Системное правило действует на все календари и управляется только из консоли. */
  system: boolean;

  type: RuleType;
  comment: string;
  startDate?: plainDate;
  endDate?: plainDate;

  /** ЧЧ:ММ по часам владельца. */
  startTime?: string;

  endTime?: string;

  /** 1 — понедельник, 7 — воскресенье. */
  weekday?: int32;
}

model AvailabilityRuleInput {
  type: RuleType;
  startDate?: plainDate;
  endDate?: plainDate;

  @pattern("^([01]\\d|2[0-3]):[0-5]\\d$")
  startTime?: string;

  @pattern("^([01]\\d|2[0-3]):[0-5]\\d$")
  endTime?: string;

  @minValue(1)
  @maxValue(7)
  weekday?: int32;

  @maxLength(255)
  comment?: string = "";
}

// ---------- Ошибки ----------

model Violation {
  field: string;
  message: string;
}

model ApiError {
  /** Машинный код: slot_unavailable, validation_failed, unauthorized и другие. */
  code: string;

  message: string;
  violations?: Violation[];
}

@error
model BadRequest {
  @statusCode statusCode: 400;
  @body body: ApiError;
}

@error
model Unauthorized {
  @statusCode statusCode: 401;
  @body body: ApiError;
}

@error
model NotFound {
  @statusCode statusCode: 404;
  @body body: ApiError;
}

@error
model SlotUnavailable {
  @statusCode statusCode: 409;
  @body body: ApiError;
}

/** Действие нарушает правило основного типа встречи. */
@error
model Conflict {
  @statusCode statusCode: 409;
  @body body: ApiError;
}

@error
model ValidationFailed {
  @statusCode statusCode: 422;
  @body body: ApiError;
}

// ---------- Гостевые операции (без регистрации и входа) ----------

@tag("public")
@route("/api/calendar")
interface DefaultCalendar {
  /** Единственный календарь приложения: с него начинается главная страница. */
  @get
  @operationId("getDefaultCalendar")
  read(): CalendarProfile | NotFound;
}

@tag("public")
@route("/api/calendars/{slug}")
interface PublicCalendar {
  @get
  @operationId("getCalendar")
  read(@path slug: string): CalendarProfile | NotFound;

  @get
  @route("/event-types")
  @operationId("listEventTypes")
  eventTypes(@path slug: string): EventType[] | NotFound;

  @get
  @route("/event-types/{eventTypeId}/slots")
  @operationId("listSlots")
  slots(@path slug: string, @path eventTypeId: int32): SlotCalendar | NotFound;

  /**
   * Ближайший свободный слот в окне записи, который начинается позже after
   * (по умолчанию — позже текущего момента).
   */
  @get
  @route("/event-types/{eventTypeId}/nearest-slot")
  @operationId("getNearestSlot")
  nearestSlot(
    @path slug: string,
    @path eventTypeId: int32,
    @query after?: utcDateTime,
  ): NearestSlot | BadRequest | NotFound;

  /** Запись на свободный слот. 409 — время занято, закрыто или уже недоступно. */
  @post
  @route("/bookings")
  @operationId("createBooking")
  book(@path slug: string, @body body: BookingInput):
    | {
        @statusCode statusCode: 201;
        @body booking: BookingConfirmation;
      }
    | BadRequest
    | NotFound
    | SlotUnavailable
    | ValidationFailed;
}

// ---------- Вход владельца (сессия в cookie) ----------

@tag("auth")
@route("/api/auth")
interface Auth {
  @post
  @route("/login")
  @operationId("login")
  login(@body body: LoginInput): Me | BadRequest | Unauthorized;

  @post
  @route("/logout")
  @operationId("logout")
  logout(): NoContentResponse;

  @get
  @route("/me")
  @operationId("getMe")
  me(): Me | Unauthorized;
}

// ---------- Кабинет владельца ----------

@tag("owner")
@route("/api/owner")
interface Owner {
  /** Предстоящие и идущие сейчас встречи всех типов, ближайшие первыми. */
  @get
  @route("/bookings")
  @operationId("listUpcomingBookings")
  bookings(): OwnerBooking[] | Unauthorized;

  /**
   * Отменяет встречу владельца: освободившееся время снова доступно для записи.
   * Повторная отмена уже отменённой встречи ничего не меняет.
   */
  @delete
  @route("/bookings/{id}")
  @operationId("cancelBooking")
  cancelBooking(@path id: int32): NoContentResponse | Unauthorized | NotFound;

  @get
  @route("/event-types")
  @operationId("listOwnerEventTypes")
  eventTypes(): OwnerEventType[] | Unauthorized;

  @post
  @route("/event-types")
  @operationId("createEventType")
  createEventType(@body body: EventTypeInput):
    | {
        @statusCode statusCode: 201;
        @body eventType: OwnerEventType;
      }
    | BadRequest
    | Unauthorized
    | ValidationFailed;

  /**
   * Уже созданные встречи сохраняют своё время окончания.
   * 409 primary_event_type_required — основной тип нельзя скрыть.
   */
  @put
  @route("/event-types/{id}")
  @operationId("updateEventType")
  updateEventType(@path id: int32, @body body: EventTypeInput):
    | OwnerEventType
    | BadRequest
    | Unauthorized
    | NotFound
    | Conflict
    | ValidationFailed;

  /**
   * Сделать тип встречи основным; отметка с прежнего основного снимается.
   * 409 event_type_hidden — скрытый тип нельзя сделать основным.
   */
  @put
  @route("/event-types/{id}/primary")
  @operationId("makeEventTypePrimary")
  makePrimary(@path id: int32): OwnerEventType | Unauthorized | NotFound | Conflict;

  /** Системные правила и правила владельца. */
  @get
  @route("/availability-rules")
  @operationId("listAvailabilityRules")
  rules(): AvailabilityRule[] | Unauthorized;

  @post
  @route("/availability-rules")
  @operationId("createAvailabilityRule")
  createRule(@body body: AvailabilityRuleInput):
    | {
        @statusCode statusCode: 201;
        @body rule: AvailabilityRule;
      }
    | BadRequest
    | Unauthorized
    | ValidationFailed;

  @delete
  @route("/availability-rules/{id}")
  @operationId("deleteAvailabilityRule")
  deleteRule(@path id: int32): NoContentResponse | Unauthorized | NotFound;
}
