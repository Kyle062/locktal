import GroupManager from "../features/groups/GroupManager.jsx";
import useGroupsSection from "../features/groups/useGroupsSection.js";

export default function GroupsPage({ sessionToken, account, onOpenGroup }) {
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
        onOpenGroup={onOpenGroup}
      />
    </div>
  );
}
