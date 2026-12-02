import UserSearch from "./UserSearch.jsx";
import IncomingRequests from "./IncomingRequests.jsx";
import ContactsList from "./ContactsList.jsx";
import BlockedUsers from "./BlockedUsers.jsx";

export default function ContactsSection({
  sessionToken,
  requestsKey,
  contactsKey,
  onRequestsChanged,
  onContactsChanged,
  onRelationshipChanged,
  onOpenChat,
}) {
  return (
    <div className="ws-section">
      <UserSearch
        sessionToken={sessionToken}
        onOpenChat={onOpenChat}
        onRequestChanged={onRelationshipChanged}
      />
      <IncomingRequests
        sessionToken={sessionToken}
        refreshKey={requestsKey}
        onAccepted={onRelationshipChanged}
      />
      <ContactsList
        sessionToken={sessionToken}
        refreshKey={contactsKey}
        onChanged={onContactsChanged}
        onOpenChat={onOpenChat}
      />
      <BlockedUsers
        sessionToken={sessionToken}
        refreshKey={requestsKey}
        onChanged={onRelationshipChanged}
      />
    </div>
  );
}
