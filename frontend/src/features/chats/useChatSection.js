import { useCallback, useEffect, useState } from "react";
import { useRealtime } from "../../hooks/useRealtime.js";
import {
  findUserByKey,
  getUserPublicProfile,
} from "../contacts/contactsApi.js";

export default function useChatSection({ sessionToken }) {
  const [selectedContact, setSelectedContact] = useState(null);
  const [contactProfile, setContactProfile] = useState(null);
  const [historyTarget, setHistoryTarget] = useState(null);
  const [historyBusy, setHistoryBusy] = useState(false);
  const [historyError, setHistoryError] = useState("");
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

  function askForHistoryKey(contact) {
    setHistoryTarget(contact);
    setHistoryError("");
  }

  async function confirmHistoryKey(key) {
    if (!historyTarget || historyBusy) return;

    setHistoryBusy(true);
    setHistoryError("");

    try {
      const result = await findUserByKey(sessionToken, key);
      const match = result.users.find((user) => user.key_type === "private");

      if (!match || match.user_id !== historyTarget.user_id) {
        setHistoryError(
          `That private key does not belong to ${historyTarget.display_name}.`,
        );
        return;
      }

      const contact = historyTarget;
      setHistoryTarget(null);
      openChat(contact);
    } catch (error) {
      setHistoryError(error.message || "Could not check that key.");
    } finally {
      setHistoryBusy(false);
    }
  }

  return {
    selectedContact,
    contactProfile,
    historyTarget,
    historyBusy,
    historyError,
    historyKey,
    openChat,
    askForHistoryKey,
    confirmHistoryKey,
    closeHistoryPrompt: () => {
      if (!historyBusy) setHistoryTarget(null);
    },
  };
}
