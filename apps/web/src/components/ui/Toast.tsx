import { createContext, useCallback, useContext, useState, type ReactNode } from "react";
import { CircleAlert, CircleCheck } from "lucide-react";

const ToastContext = createContext<(message: string, kind?: "error") => void>(() => {});

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<{ id: number; message: string; error: boolean }[]>([]);
  const show = useCallback((message: string, kind?: "error") => {
    const id = Date.now() + Math.random();
    setToasts((all) => [...all, { id, message, error: kind === "error" }]);
    window.setTimeout(() => setToasts((all) => all.filter((t) => t.id !== id)), (kind === "error" ? 6000 : 2800));
  }, []);
  return (
    <ToastContext.Provider value={show}>
      {children}
      <div className="toasts">
        {toasts.map((t) => (
          <div key={t.id} role={t.error ? "alert" : "status"} className={t.error ? "toast toast--error" : "toast"}>
            {t.error ? <CircleAlert /> : <CircleCheck />}
            {t.message}
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  return useContext(ToastContext);
}
