import { type FormEvent, useCallback, useState } from 'react';

import { ApiFailure, asFailure, call } from '../api/call';
import {
  createEventType,
  type EventTypeInput,
  listOwnerEventTypes,
  makeEventTypePrimary,
  type OwnerEventType,
  updateEventType,
} from '../api/generated';
import { useLoad } from '../lib/useLoad';

export function OwnerEventTypesPage() {
  const { data, error, reload } = useLoad(useCallback(() => call(listOwnerEventTypes()), []));
  const [editing, setEditing] = useState<OwnerEventType>();
  const [failure, setFailure] = useState<ApiFailure>();
  const fields = failure?.fieldErrors() ?? {};

  const save = async (body: EventTypeInput, id?: number) => {
    setFailure(undefined);
    try {
      await call(id === undefined ? createEventType({ body }) : updateEventType({ path: { id }, body }));
      reload();
      return true;
    } catch (reason) {
      setFailure(asFailure(reason));
      return false;
    }
  };

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const element = event.currentTarget;
    const form = new FormData(element);
    const saved = await save(
      {
        title: String(form.get('title')),
        description: String(form.get('description')),
        durationMinutes: Number(form.get('durationMinutes')),
        active: editing?.active ?? true,
      },
      editing?.id,
    );
    if (saved) {
      element.reset();
      setEditing(undefined);
    }
  };

  const makePrimary = async (id: number) => {
    setFailure(undefined);
    try {
      await call(makeEventTypePrimary({ path: { id } }));
      reload();
    } catch (reason) {
      setFailure(asFailure(reason));
    }
  };

  const toggle = ({ id, title, description, durationMinutes, active }: OwnerEventType) =>
    save({ title, description, durationMinutes, active: !active }, id);

  return (
    <>
      <h1>Типы встреч</h1>
      {(error || failure) && <p className="flash flash-error">{(error ?? failure)?.message}</p>}
      {data && (
        <table>
          <thead>
            <tr>
              <th>Название</th>
              <th>Минут</th>
              <th>Описание</th>
              <th>Гостям</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {data.map((type) => (
              <tr key={type.id}>
                <td>
                  {type.title} {type.primary && <span className="badge">Основной</span>}
                </td>
                <td>{type.durationMinutes}</td>
                <td>{type.description}</td>
                <td>{type.active ? 'виден' : 'скрыт'}</td>
                <td className="actions">
                  <button type="button" className="link" onClick={() => setEditing(type)}>
                    Изменить
                  </button>
                  {/* Основной тип нельзя скрыть, пока основным не отмечен другой. */}
                  {!type.primary && (
                    <button type="button" className="link" onClick={() => toggle(type)}>
                      {type.active ? 'Скрыть' : 'Показать'}
                    </button>
                  )}
                  {type.active && !type.primary && (
                    <button type="button" className="link" onClick={() => makePrimary(type.id)}>
                      Сделать основным
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      <h2>{editing ? 'Изменить тип встречи' : 'Новый тип встречи'}</h2>
      {editing && <p className="muted">Время уже созданных встреч не изменится.</p>}
      {/* key пересоздаёт форму, чтобы поля получили значения выбранного типа. */}
      <form onSubmit={submit} key={editing?.id ?? 'new'}>
        <label>
          Название
          <input name="title" defaultValue={editing?.title} maxLength={120} required />
        </label>
        {fields.title && <p className="field-error">{fields.title}</p>}
        <label>
          Описание
          <textarea name="description" defaultValue={editing?.description} maxLength={2000} required />
        </label>
        {fields.description && <p className="field-error">{fields.description}</p>}
        <label>
          Длительность, минут
          <input
            name="durationMinutes"
            type="number"
            min={5}
            max={540}
            step={5}
            defaultValue={editing?.durationMinutes ?? 30}
            required
          />
        </label>
        {fields.durationMinutes && <p className="field-error">{fields.durationMinutes}</p>}
        <button type="submit">{editing ? 'Сохранить' : 'Добавить'}</button>{' '}
        {editing && (
          <button type="button" className="link" onClick={() => setEditing(undefined)}>
            Отменить
          </button>
        )}
      </form>
    </>
  );
}
