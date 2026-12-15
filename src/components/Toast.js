'use client';

import { createContext, useContext, useState, useCallback, useMemo } from 'react';
import Icon from './Icon';

const ToastContext = createContext();

export function useToast() {
  return useContext(ToastContext);
}

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);

  const addToast = useCallback((message, type = 'success') => {
    const id = Date.now();
    setToasts((prev) => [...prev, { id, message, type }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3000);
  }, []);

  // Objek stabil supaya komponen yang memakai toast di dependency efek tidak memuat ulang terus
  const toast = useMemo(() => ({
    success: (msg) => addToast(msg, 'success'),
    error: (msg) => addToast(msg, 'error'),
    warning: (msg) => addToast(msg, 'warning'),
  }), [addToast]);

  return (
    <ToastContext.Provider value={toast}>
      {children}
      <div className="toast-container">
        {toasts.map((t) => (
          <div key={t.id} className={`toast toast-${t.type}`}>
            {t.type === 'success' && <Icon name="check-circle" />}
            {t.type === 'error' && <Icon name="x-circle" />}
            {t.type === 'warning' && <Icon name="alert" />}
            {t.message}
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}
