import GroupManager from "./GroupManager.jsx";
import useGroupsSection from "./useGroupsSection.js";

export default function GroupsSection({ sessionToken, account }) {
  const { groups, invitations, loading, error, reloadGroups } =
    useGroupsSection({ sessionToken });

  return (
    <div className="ws-section">
      <GroupManager
        sessionToken={sessionToken}
        account={account}
        groups={groups}
        invitations={invitations}
        loading={loading}
        error={error}
        reloadGroups={reloadGroups}
      />
    </div>
  );
}
