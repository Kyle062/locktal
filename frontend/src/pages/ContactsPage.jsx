import UserSearch from "../features/contacts/UserSearch.jsx";
import IncomingRequests from "../features/contacts/IncomingRequests.jsx";
import ContactsList from "../features/contacts/ContactsList.jsx";
import BlockedUsers from "../features/contacts/BlockedUsers.jsx";

export default function ContactsPage({
  sessionToken,
  requestsKey,
  contactsKey,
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
