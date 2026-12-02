import { useCallback, useState } from "react";
import { useRealtime } from "../../hooks/useRealtime.js";

export default function useContactsSection() {
  const [requestsKey, setRequestsKey] = useState(0);
  const [contactsKey, setContactsKey] = useState(0);

  const refreshRequests = useCallback(() => {
    setRequestsKey((current) => current + 1);
  }, []);

  const refreshContacts = useCallback(() => {
    setContactsKey((current) => current + 1);
  }, []);

  const refreshBoth = useCallback(() => {
    setRequestsKey((current) => current + 1);
    setContactsKey((current) => current + 1);
  }, []);

  useRealtime((event) => {
    if (event.type === "relationship_update" || event.type === "message_request") {
      refreshBoth();
      return;
    }

    if (event.type === "direct_message") {
      setContactsKey((current) => current + 1);
    }
  });

  return {
    requestsKey,
    contactsKey,
    refreshRequests,
    refreshContacts,
    refreshBoth,
  };
}
