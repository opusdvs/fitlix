import { useEffect, useState } from "react";
import { codeCooldownSeconds } from "./api";

export function useCodeCooldown(address: string) {
  const email = address.toLowerCase();
  const [request, setRequest] = useState({ email: "", until: 0 });
  const [now, setNow] = useState(0);
  const running = request.until > now;

  function start(seconds = codeCooldownSeconds) {
    const time = Date.now();
    setNow(time);
    setRequest({ email, until: time + seconds * 1000 });
  }

  useEffect(() => {
    if (!running) return;
    const update = () => setNow(Date.now());
    const timer = window.setInterval(update, 1000);
    document.addEventListener("visibilitychange", update);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", update);
    };
  }, [running]);

  const sameEmail = email !== "" && request.email === email;
  const seconds = Math.ceil((request.until - now) / 1000);
  const countdown =
    sameEmail && running
      ? `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`
      : null;
  return { start, countdown, sameEmail };
}
