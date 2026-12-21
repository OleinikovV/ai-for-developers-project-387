import { type FormEvent, useState } from 'react';
import { Navigate } from 'react-router';

import { asFailure, call } from '../api/call';
import { login, type Me } from '../api/generated';

export function LoginPage({ me, onLogin }: { me: Me | null; onLogin: (me: Me) => void }) {
  const [message, setMessage] = useState<string>();

  if (me) return <Navigate to="/owner/bookings" replace />;

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    try {
      onLogin(
        await call(login({ body: { email: String(form.get('email')), password: String(form.get('password')) } })),
      );
    } catch (reason) {
      setMessage(asFailure(reason).message);
    }
  };

  return (
    <>
      <h1>Вход для владельца</h1>
      {message && (
        <p className="flash flash-error" role="alert">
          {message}
        </p>
      )}
      <form onSubmit={submit}>
        <label>
          Почта
          <input name="email" type="email" autoComplete="username" required />
        </label>
        <label>
          Пароль
          <input name="password" type="password" autoComplete="current-password" required />
        </label>
        <button type="submit">Войти</button>
      </form>
    </>
  );
}
