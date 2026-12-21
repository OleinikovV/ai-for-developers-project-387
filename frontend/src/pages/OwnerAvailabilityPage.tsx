import { type FormEvent, useCallback, useState } from 'react';

import { ApiFailure, asFailure, call } from '../api/call';
import {
  type AvailabilityRule,
  createAvailabilityRule,
  deleteAvailabilityRule,
  listAvailabilityRules,
  type RuleType,
} from '../api/generated';
import { day } from '../lib/format';
import { useLoad } from '../lib/useLoad';

const TYPES: Record<RuleType, string> = {
  day: 'Закрыть день',
  interval: 'Закрыть время',
  weekly: 'По дню недели',
};
const WEEKDAYS = ['Понедельник', 'Вторник', 'Среда', 'Четверг', 'Пятница', 'Суббота', 'Воскресенье'];

const date = (value: string) => day(value, { day: 'numeric', month: 'long', year: 'numeric' });

function period(rule: AvailabilityRule): string {
  return [
    rule.weekday && WEEKDAYS[rule.weekday - 1],
    rule.startDate && `с ${date(rule.startDate)}`,
    rule.endDate && `по ${date(rule.endDate)}`,
    rule.startTime && `${rule.startTime}–${rule.endTime}`,
  ]
    .filter(Boolean)
    .join(' ');
}

export function OwnerAvailabilityPage() {
  const { data, error, reload } = useLoad(useCallback(() => call(listAvailabilityRules()), []));
  const [failure, setFailure] = useState<ApiFailure>();
  const fields = failure?.fieldErrors() ?? {};

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const element = event.currentTarget;
    const form = new FormData(element);
    const value = (name: string) => String(form.get(name) ?? '') || undefined;
    setFailure(undefined);
    try {
      await call(
        createAvailabilityRule({
          body: {
            type: value('type') as RuleType,
            startDate: value('startDate'),
            endDate: value('endDate'),
            startTime: value('startTime'),
            endTime: value('endTime'),
            weekday: value('weekday') ? Number(value('weekday')) : undefined,
            comment: value('comment'),
          },
        }),
      );
      element.reset();
      reload();
    } catch (reason) {
      setFailure(asFailure(reason));
    }
  };

  const remove = async (id: number) => {
    setFailure(undefined);
    try {
      await call(deleteAvailabilityRule({ path: { id } }));
      reload();
    } catch (reason) {
      setFailure(asFailure(reason));
    }
  };

  const fieldError = (name: string) => fields[name] && <p className="field-error">{fields[name]}</p>;

  return (
    <>
      <h1>Доступность</h1>
      <p>
        Все дни открыты с 9:00 до 18:00. Правила ниже закрывают время для записи и не отменяют уже созданные встречи.
      </p>
      {(error || failure) && <p className="flash flash-error">{(error ?? failure)?.message}</p>}
      {data?.length === 0 && <p>Ограничений нет.</p>}
      {data && data.length > 0 && (
        <table>
          <thead>
            <tr>
              <th>Правило</th>
              <th>Когда</th>
              <th>Комментарий</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {data.map((rule) => (
              <tr key={rule.id}>
                <td>
                  {TYPES[rule.type]} {rule.system && <span className="muted">(системное)</span>}
                </td>
                <td>{period(rule)}</td>
                <td>{rule.comment}</td>
                <td>
                  {!rule.system && (
                    <button type="button" className="link" onClick={() => remove(rule.id)}>
                      Удалить
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      <h2>Новое правило</h2>
      <p className="muted">
        «Закрыть день» — нужны даты. «Закрыть время» — даты и время. «По дню недели» — день недели, время и даты по
        желанию.
      </p>
      <form onSubmit={submit}>
        <label>
          Тип правила
          <select name="type">
            {Object.entries(TYPES).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <label>
          С даты
          <input name="startDate" type="date" />
        </label>
        {fieldError('startDate')}
        <label>
          По дату
          <input name="endDate" type="date" />
        </label>
        {fieldError('endDate')}
        <label>
          День недели
          <select name="weekday">
            <option value="">—</option>
            {WEEKDAYS.map((label, index) => (
              <option key={label} value={index + 1}>
                {label}
              </option>
            ))}
          </select>
        </label>
        {fieldError('weekday')}
        <label>
          С времени
          <input name="startTime" type="time" />
        </label>
        {fieldError('startTime')}
        <label>
          До времени
          <input name="endTime" type="time" />
        </label>
        {fieldError('endTime')}
        <label>
          Комментарий
          <input name="comment" maxLength={255} />
        </label>
        <button type="submit">Добавить правило</button>
      </form>
    </>
  );
}
