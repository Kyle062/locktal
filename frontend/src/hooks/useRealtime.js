import { useEffect, useRef } from "react";
import { subscribeRealtime } from "../services/realtime.js";

export function useRealtime(handler) {
  const handlerRef = useRef(handler);
  handlerRef.current = handler;

  useEffect(
    () => subscribeRealtime((event) => handlerRef.current(event)),
    [],
  );
}
