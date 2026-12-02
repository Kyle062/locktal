import { useCallback, useEffect, useState } from "react";
import { listGroupInvitations, listGroups } from "./groupsApi.js";
import { useRealtime } from "../../hooks/useRealtime.js";

export default function useGroupsSection({ sessionToken }) {
  const [groups, setGroups] = useState([]);
  const [invitations, setInvitations] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const reloadGroups = useCallback(
    async (showLoading = true) => {
      if (showLoading) setLoading(true);
      setError("");

      try {
        const [groupsResult, invitationsResult] = await Promise.all([
          listGroups(sessionToken),
          listGroupInvitations(sessionToken),
        ]);
        setGroups(groupsResult.groups || []);
        setInvitations(invitationsResult.invitations || []);
      } catch (err) {
        setError(err.message || "Could not load groups.");
      } finally {
        if (showLoading) setLoading(false);
      }
    },
    [sessionToken],
  );

  useEffect(() => {
    reloadGroups();
  }, [reloadGroups]);

  useRealtime((event) => {
    if (event.type === "group_update" || event.type === "group_invitation") {
      reloadGroups(false);
    }
  });

  return { groups, invitations, loading, error, reloadGroups };
}
