import { useCallback, useEffect, useState } from "react";
import { useRealtime } from "../../hooks/useRealtime.js";
import { getUserPublicProfile } from "../contacts/contactsApi.js";

export default function useChatSection({ sessionToken }) {
  const [selectedContact, setSelectedContact] = useState(null);
  const [contactProfile, setContactProfile] = useState(null);
  const [historyKey, setHistoryKey] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setContactProfile(null);

    if (!selectedContact?.user_id) return () => {};

    getUserPublicProfile(sessionToken, selectedContact.user_id)
      .then((profile) => {
        if (!cancelled) setContactProfile(profile);
      })
      .catch(() => {
        if (!cancelled) setContactProfile(null);
      });

    return () => {
      cancelled = true;
    };
  }, [sessionToken, selectedContact]);

  useRealtime((event) => {
    if (
      event.type === "direct_message" ||
      event.type === "direct_message_status" ||
      event.type === "relationship_update"
    ) {
      setHistoryKey((current) => current + 1);
    }
  });

  const openChat = useCallback((contact) => {
    setSelectedContact(contact);
  }, []);

  // Opening recent history does not require re-entering any private key.
  const askForHistoryKey = useCallback((contact) => {
    setSelectedContact(contact);
  }, []);

  return {
    selectedContact,
    contactProfile,
    historyTarget: null,
    historyBusy: false,
    historyError: "",
    historyKey,
    openChat,
    askForHistoryKey,
    confirmHistoryKey: async () => {},
    closeHistoryPrompt: () => {},
  };
}
