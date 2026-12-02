import { useEffect, useRef } from "react";
import { subscribeRealtime } from "../services/realtimeClient.js";

export function useRealtime(handler) {
  const handlerRef = useRef(handler);
  handlerRef.current = handler;

  useEffect(
    () => subscribeRealtime((event) => handlerRef.current(event)),
    [],
  );
}
