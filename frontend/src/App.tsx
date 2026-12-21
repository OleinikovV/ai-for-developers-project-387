import { useEffect, useState } from 'react';
import { Link, Navigate, Route, Routes, useNavigate } from 'react-router';

import { call } from './api/call';
import { getMe, logout, type Me } from './api/generated';
import { EventTypesPage } from './pages/EventTypesPage';
import { HomePage } from './pages/HomePage';
import { LoginPage } from './pages/LoginPage';
import { OwnerAvailabilityPage } from './pages/OwnerAvailabilityPage';
import { OwnerBookingsPage } from './pages/OwnerBookingsPage';
import { OwnerEventTypesPage } from './pages/OwnerEventTypesPage';
import { QuickBookingPage } from './pages/QuickBookingPage';
import { SlotsPage } from './pages/SlotsPage';

export function App() {
  // undefined — ещё не знаем, вошёл ли владелец; null — не вошёл.
  const [me, setMe] = useState<Me | null>();
  const navigate = useNavigate();

  useEffect(() => {
    call(getMe()).then(setMe, () => setMe(null));
  }, []);

  const signOut = async () => {
    await logout();
    setMe(null);
    navigate('/login');
  };

  const owner = (page: (me: Me) => React.ReactNode) => {
    if (me === undefined) return <p>Загрузка…</p>;
    return me ? page(me) : <Navigate to="/login" replace />;
  };

  return (
    <>
      <header className="header">
        <Link className="brand" to="/">
          Календарь звонков
        </Link>
        <nav>
          {me ? (
            <>
              <Link to="/owner/bookings">Предстоящие звонки</Link>
              <Link to="/owner/event-types">Типы встреч</Link>
              <Link to="/owner/availability">Доступность</Link>
              <button type="button" className="link" onClick={signOut}>
                Выйти
              </button>
            </>
          ) : (
            <Link to="/login">Вход для владельца</Link>
          )}
        </nav>
      </header>
      <main>
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/quick-booking" element={<QuickBookingPage />} />
          <Route path="/book/:slug" element={<EventTypesPage />} />
          <Route path="/book/:slug/:eventTypeId" element={<SlotsPage />} />
          <Route path="/login" element={<LoginPage me={me ?? null} onLogin={setMe} />} />
          <Route path="/owner/bookings" element={owner((user) => <OwnerBookingsPage me={user} />)} />
          <Route path="/owner/event-types" element={owner(() => <OwnerEventTypesPage />)} />
          <Route path="/owner/availability" element={owner(() => <OwnerAvailabilityPage />)} />
          <Route path="*" element={<h1>Страница не найдена</h1>} />
        </Routes>
      </main>
    </>
  );
}
