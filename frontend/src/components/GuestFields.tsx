/** Имя и почта гостя с ошибками у полей: общая часть обычной и быстрой записи. */
export function GuestFields({ errors }: { errors: Record<string, string> }) {
  return (
    <>
      <label>
        Ваше имя
        <input name="guestName" autoComplete="name" maxLength={120} required />
      </label>
      {errors.guestName && <p className="field-error">{errors.guestName}</p>}
      <label>
        Почта
        <input name="guestEmail" type="email" autoComplete="email" maxLength={180} required />
      </label>
      {errors.guestEmail && <p className="field-error">{errors.guestEmail}</p>}
    </>
  );
}

/** Имя и почта из отправленной формы. */
export function guestFrom(form: FormData) {
  return { guestName: String(form.get('guestName')), guestEmail: String(form.get('guestEmail')) };
}
