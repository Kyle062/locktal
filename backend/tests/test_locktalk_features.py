import base64
import secrets
import sys
from pathlib import Path

import pytest
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import ec, utils
from fastapi.testclient import TestClient

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from main import app
from app.api.groups import MAX_GROUP_MEMBERS, ensure_tables
from app.api.realtime import hub
from app.db.connection import get_connection


client = TestClient(app)


def _sign_p256(private_key, message: str) -> str:
    der_sig = private_key.sign(message.encode("utf-8"), ec.ECDSA(hashes.SHA256()))
    r, s = utils.decode_dss_signature(der_sig)
    raw = r.to_bytes(32, "big") + s.to_bytes(32, "big")
    return base64.b64encode(raw).decode("ascii")


def _create_user(created_ids: list[str], name: str) -> dict:
    account_key = secrets.token_hex(32)
    reg = client.post(
        "/accounts/register",
        json={"display_name": name, "account_key": account_key},
    )
    assert reg.status_code == 201, reg.text
    data = reg.json()
    user_id = data["user_id"]
    created_ids.append(user_id)

    login = client.post(
        "/accounts/login",
        json={"user_id": user_id, "account_key": account_key},
    )
    assert login.status_code == 200, login.text
    ticket = login.json()["login_ticket"]

    priv = ec.generate_private_key(ec.SECP256R1())
    pub_spki = base64.b64encode(
        priv.public_key().public_bytes(
            serialization.Encoding.DER,
            serialization.PublicFormat.SubjectPublicKeyInfo,
        )
    ).decode("ascii")

    ch = client.post(
        "/devices/registration/challenge",
        json={
            "login_ticket": ticket,
            "device_name": f"{name}-device",
            "public_key_spki": pub_spki,
        },
    )
    assert ch.status_code == 200, ch.text
    ch_data = ch.json()

    sig = _sign_p256(priv, ch_data["message"])
    done = client.post(
        "/devices/registration/complete",
        json={
            "login_ticket": ticket,
            "device_id": ch_data["device_id"],
            "challenge_id": ch_data["challenge_id"],
            "signature": sig,
        },
    )
    assert done.status_code == 200, done.text
    token = done.json()["session_token"]

    return {
        "user_id": user_id,
        "display_name": name,
        "account_key": account_key,
        "public_key": data["public_key"],
        "private_key": data["private_key"],
        "device_id": ch_data["device_id"],
        "token": token,
        "headers": {"Authorization": f"Bearer {token}"},
    }


@pytest.fixture
def temp_users():
    created_ids: list[str] = []
    # Ensure group schema migration has run cleanly
    conn = get_connection()
    try:
        ensure_tables(conn)
    finally:
        conn.close()

    hub._connections.clear()
    hub._last_seen.clear()

    yield lambda name: _create_user(created_ids, name)

    hub._connections.clear()
    hub._last_seen.clear()
    if created_ids:
        conn = get_connection()
        try:
            with conn.cursor() as cur:
                placeholders = ", ".join(["%s"] * len(created_ids))
                cur.execute(
                    f"DELETE FROM accounts WHERE user_id IN ({placeholders})",
                    created_ids,
                )
            conn.commit()
        finally:
            conn.close()


def _set_online(user_ids: list[str]):
    hub._connections.clear()
    hub._last_seen.clear()
    for uid in user_ids:
        hub.touch_user(uid)


def test_account_keys_public_profile_and_device_logout(temp_users):
    alice = temp_users("Alice")
    bob = temp_users("Bob")

    # Wrong account key fails reveal-private-key
    bad = client.post(
        "/accounts/reveal-private-key",
        headers=alice["headers"],
        json={"account_key": "0" * 64},
    )
    assert bad.status_code == 401

    good = client.post(
        "/accounts/reveal-private-key",
        headers=alice["headers"],
        json={"account_key": alice["account_key"]},
    )
    assert good.status_code == 200
    assert good.json()["private_key"] == alice["private_key"]

    # Public key lookup returns fingerprint and relationship status
    find_pub = client.post(
        "/users/find",
        headers=alice["headers"],
        json={"key": bob["public_key"]},
    )
    assert find_pub.status_code == 200
    found = find_pub.json()["users"][0]
    assert found["key_type"] == "public"
    assert found["public_key"] == bob["public_key"]
    assert found["relationship_status"] == "none"
    assert len(found["fingerprint"].replace(" ", "")) == 16

    profile = client.get(f"/users/{bob['user_id']}/public-key", headers=alice["headers"])
    assert profile.status_code == 200
    assert profile.json()["public_key"] == bob["public_key"]

    # Device list reports is_signed_in=True, then False after device logout
    devs = client.get("/devices", headers=alice["headers"])
    assert devs.status_code == 200
    assert devs.json()["devices"][0]["is_signed_in"] is True

    out = client.post(
        f"/devices/{alice['device_id']}/logout",
        headers=alice["headers"],
    )
    assert out.status_code == 200
    assert out.json()["was_current"] is True

    cur = client.get("/sessions/current", headers=alice["headers"])
    assert cur.status_code == 401


def test_direct_messages_seen_and_list(temp_users):
    alice = temp_users("AliceDM")
    bob = temp_users("BobDM")

    req = client.post(
        "/message-requests",
        headers=alice["headers"],
        json={"recipient_user_id": bob["user_id"]},
    )
    assert req.status_code == 200
    inc = client.get("/message-requests/incoming", headers=bob["headers"]).json()["requests"]
    req_id = inc[0]["request_id"]
    acc = client.post(
        f"/message-requests/{req_id}/respond",
        headers=bob["headers"],
        json={"action": "accept"},
    )
    assert acc.status_code == 200

    sent = client.post(
        "/direct-messages",
        headers=alice["headers"],
        json={"recipient_user_id": bob["user_id"], "body": "Hello Bob"},
    )
    assert sent.status_code == 200
    msg_id = sent.json()["message"]["message_id"]

    ack = client.post(
        f"/direct-messages/{alice['user_id']}/delivered",
        headers=bob["headers"],
        json={"message_ids": [msg_id]},
    )
    assert ack.status_code == 200

    seen = client.post(
        f"/direct-messages/{alice['user_id']}/seen",
        headers=bob["headers"],
        json={"message_ids": [msg_id]},
    )
    assert seen.status_code == 200

    msgs = client.get(f"/direct-messages/{bob['user_id']}", headers=alice["headers"])
    assert msgs.status_code == 200
    loaded = msgs.json()["messages"][0]
    assert loaded["delivered_at"] is not None
    assert loaded["recipient_seen_at"] is not None


def _add_and_accept(group_id: int, proposer, target, voters_approve: list, share_history: bool = False):
    _set_online([v["user_id"] for v in voters_approve])
    p = client.post(
        f"/groups/{group_id}/votes",
        headers=proposer["headers"],
        json={"action_type": "add_member", "target_identifier": target["private_key"]},
    )
    assert p.status_code == 200, p.text
    vid = p.json()["vote_id"]
    for v in voters_approve:
        c = client.post(
            f"/groups/{group_id}/votes/{vid}/cast",
            headers=v["headers"],
            json={"decision": "approve", "share_history": share_history},
        )
        assert c.status_code == 200, c.text
    invs = client.get("/groups/invitations", headers=target["headers"]).json()["invitations"]
    inv_id = next(i["invitation_id"] for i in invs if i["group_id"] == group_id)
    acc = client.post(
        f"/groups/invitations/{inv_id}/respond",
        headers=target["headers"],
        json={"action": "accept"},
    )
    assert acc.status_code == 200, acc.text


def test_groups_roles_weights_history_blocks_and_succession(temp_users):
    u1 = temp_users("Main")
    u2 = temp_users("AdminA")
    u3 = temp_users("AdminB")
    u4 = temp_users("MemberC")
    u5 = temp_users("BlockedU")

    # Create group (u1 is main_admin)
    g = client.post("/groups", headers=u1["headers"], json={"name": "Secret Room"})
    assert g.status_code == 200
    gid = g.json()["group"]["group_id"]

    # Send pre-join message
    assert client.post(
        f"/groups/{gid}/messages",
        headers=u1["headers"],
        json={"body": "Before invite"},
    ).status_code == 200

    # Add u2 and u3 without sharing history (default False)
    _add_and_accept(gid, u1, u2, [u1], share_history=False)
    _add_and_accept(gid, u1, u3, [u1], share_history=False)

    # u2 cannot rename group (only main_admin can)
    assert client.patch(
        f"/groups/{gid}/name",
        headers=u2["headers"],
        json={"name": "Hijacked"},
    ).status_code == 403
    assert client.patch(
        f"/groups/{gid}/name",
        headers=u1["headers"],
        json={"name": "Renamed Room"},
    ).status_code == 200

    # Verify u2 doesn't see pre-join message
    msgs_u2 = client.get(f"/groups/{gid}/messages", headers=u2["headers"]).json()["messages"]
    assert msgs_u2 == []

    # Promote u2 and u3 to admin (main_admin alone -> 100%)
    for target in (u2, u3):
        pv = client.post(
            f"/groups/{gid}/votes",
            headers=u1["headers"],
            json={"action_type": "promote_admin", "target_identifier": target["user_id"]},
        )
        assert pv.status_code == 200
        # Wait: when u2 is promoted, u2 is now admin; ensure u2 is offline for u3's promotion or both vote
        if target is u2:
            _set_online([u1["user_id"]])
        res = client.post(
            f"/groups/{gid}/votes/{pv.json()['vote_id']}/cast",
            headers=u1["headers"],
            json={"decision": "approve"},
        )
        if res.json()["status"] == "pending":
            client.post(
                f"/groups/{gid}/votes/{pv.json()['vote_id']}/cast",
                headers=u2["headers"],
                json={"decision": "approve"},
            )

    # Main admin cannot be demoted or removed
    assert client.post(
        f"/groups/{gid}/votes",
        headers=u2["headers"],
        json={"action_type": "demote_admin", "target_identifier": u1["user_id"]},
    ).status_code == 403
    assert client.post(
        f"/groups/{gid}/votes",
        headers=u2["headers"],
        json={"action_type": "remove_member", "target_identifier": u1["user_id"]},
    ).status_code == 403

    # Test 30% / 35% / 35% weight when u1, u2, u3 are all online:
    # u2 and u3 together = 70% > 50% passes even if u1 rejects!
    _set_online([u1["user_id"], u2["user_id"], u3["user_id"]])
    add_u4 = client.post(
        f"/groups/{gid}/votes",
        headers=u2["headers"],
        json={"action_type": "add_member", "target_identifier": u4["private_key"]},
    )
    assert add_u4.status_code == 200
    vid_u4 = add_u4.json()["vote_id"]
    # u1 rejects (30%), u2 approves with share_history=True (35%), u3 approves with share_history=True (35%) -> passes + shares history!
    r1 = client.post(f"/groups/{gid}/votes/{vid_u4}/cast", headers=u1["headers"], json={"decision": "reject"})
    assert r1.json()["status"] == "pending"  # 30% < 50%, still pending!
    r2 = client.post(f"/groups/{gid}/votes/{vid_u4}/cast", headers=u2["headers"], json={"decision": "approve", "share_history": True})
    assert r2.json()["status"] == "pending"
    r3 = client.post(f"/groups/{gid}/votes/{vid_u4}/cast", headers=u3["headers"], json={"decision": "approve", "share_history": True})
    assert r3.json()["status"] == "approved"

    # u4 accepts and SHOULD see "Before invite" because share_history passed (>50%)!
    invs_u4 = client.get("/groups/invitations", headers=u4["headers"]).json()["invitations"]
    assert len(invs_u4) == 1 and invs_u4[0]["share_history"] is True
    assert client.post(
        f"/groups/invitations/{invs_u4[0]['invitation_id']}/respond",
        headers=u4["headers"],
        json={"action": "accept"},
    ).status_code == 200
    assert len(client.get(f"/groups/{gid}/messages", headers=u4["headers"]).json()["messages"]) == 1

    # Test remove_member 50% / 25% / 25% weight: u2 + u3 alone = 50% (NOT > 50%)!
    _set_online([u1["user_id"], u2["user_id"], u3["user_id"]])
    rem_u4 = client.post(
        f"/groups/{gid}/votes",
        headers=u2["headers"],
        json={"action_type": "remove_member", "target_identifier": u4["user_id"]},
    )
    vid_rem = rem_u4.json()["vote_id"]
    client.post(f"/groups/{gid}/votes/{vid_rem}/cast", headers=u2["headers"], json={"decision": "approve"})
    res_50 = client.post(f"/groups/{gid}/votes/{vid_rem}/cast", headers=u3["headers"], json={"decision": "approve"})
    assert res_50.json()["status"] == "pending"  # 25% + 25% = 50%, strictly > 50% required!
    # Also test changing vote while pending: u2 flips to reject (25% reject, 25% approve -> still pending)
    res_flip = client.post(f"/groups/{gid}/votes/{vid_rem}/cast", headers=u2["headers"], json={"decision": "reject"})
    assert res_flip.json()["status"] == "pending"

    # Blocking prevents inviting u5 in either direction
    assert client.post(
        f"/message-requests/blocks/{u1['user_id']}",
        headers=u5["headers"],
    ).status_code == 200
    assert client.post(
        f"/groups/{gid}/votes",
        headers=u4["headers"],
        json={"action_type": "add_member", "target_identifier": u5["private_key"]},
    ).status_code == 403

    # Shared-group messages remain visible even when u2 and u4 block each other
    assert client.post(
        f"/message-requests/blocks/{u4['user_id']}",
        headers=u2["headers"],
    ).status_code == 200
    assert client.post(
        f"/groups/{gid}/messages",
        headers=u4["headers"],
        json={"body": "Visible in group despite block"},
    ).status_code == 200
    msgs_for_u2 = client.get(f"/groups/{gid}/messages", headers=u2["headers"]).json()["messages"]
    assert any(m["body"] == "Visible in group despite block" for m in msgs_for_u2)

    # Main admin leaving cancels pending votes, pauses membership, starts admin election (offline counts!)
    _set_online([])  # Nobody online!
    leave_main = client.post(f"/groups/{gid}/leave", headers=u1["headers"])
    assert leave_main.status_code == 200
    assert leave_main.json()["result"] == "election_started"

    # Membership changes paused: u4 cannot suggest while election pending
    assert client.post(
        f"/groups/{gid}/votes",
        headers=u4["headers"],
        json={"action_type": "add_member", "target_identifier": u1["private_key"]},
    ).status_code == 409

    # Remaining admins (u2, u3) vote equally; candidate may be any remaining member (u4)!
    details = client.get(f"/groups/{gid}/members", headers=u2["headers"]).json()
    assert details["group"]["membership_paused"] is True
    election = next(v for v in details["votes"] if v["action_type"] == "elect_main_admin" and v["status"] == "pending")
    evid = election["vote_id"]
    assert len(election["eligible_voters"]) == 2  # u2 and u3 (admins only)

    # u4 (member) cannot vote in admin-only election
    assert client.post(
        f"/groups/{gid}/votes/{evid}/cast",
        headers=u4["headers"],
        json={"candidate_user_id": u4["user_id"]},
    ).status_code == 403

    # u2 votes for u4 (1/2 = 50%, not > 50% -> still pending)
    e1 = client.post(
        f"/groups/{gid}/votes/{evid}/cast",
        headers=u2["headers"],
        json={"candidate_user_id": u4["user_id"]},
    )
    assert e1.json()["status"] == "pending"

    # u3 votes for u4 (2/2 = 100% -> u4 becomes main_admin and group unpauses!)
    e2 = client.post(
        f"/groups/{gid}/votes/{evid}/cast",
        headers=u3["headers"],
        json={"candidate_user_id": u4["user_id"]},
    )
    assert e2.json()["status"] == "approved"

    details_after = client.get(f"/groups/{gid}/members", headers=u4["headers"]).json()
    assert details_after["group"]["role"] == "main_admin"
    assert details_after["group"]["membership_paused"] is False


def test_group_capacity_checked_on_accept_not_invite(temp_users):
    # Create 1 group with 60 members by inserting 58 extra temp accounts? Too slow via HTTP?
    # Let's check MAX_GROUP_MEMBERS constant and verify capacity check cleanly via monkeypatching MAX_GROUP_MEMBERS=2 in groups module!
    import app.api.groups as groups_mod
    original_max = groups_mod.MAX_GROUP_MEMBERS
    groups_mod.MAX_GROUP_MEMBERS = 2
    try:
        u1 = temp_users("Cap1")
        u2 = temp_users("Cap2")
        u3 = temp_users("Cap3")
        g = client.post("/groups", headers=u1["headers"], json={"name": "Cap Group"})
        gid = g.json()["group"]["group_id"]

        # Approve invitations for BOTH u2 and u3 while group only has 1 member (invitations don't reserve!)
        _set_online([u1["user_id"]])
        for target in (u2, u3):
            pv = client.post(
                f"/groups/{gid}/votes",
                headers=u1["headers"],
                json={"action_type": "add_member", "target_identifier": target["private_key"]},
            )
            assert pv.status_code == 200
            assert client.post(
                f"/groups/{gid}/votes/{pv.json()['vote_id']}/cast",
                headers=u1["headers"],
                json={"decision": "approve"},
            ).json()["status"] == "approved"

        inv2 = client.get("/groups/invitations", headers=u2["headers"]).json()["invitations"][0]["invitation_id"]
        inv3 = client.get("/groups/invitations", headers=u3["headers"]).json()["invitations"][0]["invitation_id"]

        # u2 accepts -> reaches max 2
        assert client.post(
            f"/groups/invitations/{inv2}/respond",
            headers=u2["headers"],
            json={"action": "accept"},
        ).status_code == 200

        # u3 tries to accept -> rejected at 409 because capacity is full!
        r3 = client.post(
            f"/groups/invitations/{inv3}/respond",
            headers=u3["headers"],
            json={"action": "accept"},
        )
        assert r3.status_code == 409
    finally:
        groups_mod.MAX_GROUP_MEMBERS = original_max


def test_group_edge_cases_target_vote_offline_cancel_and_succession_variants(temp_users):
    u1 = temp_users("EdgeMain")
    u2 = temp_users("EdgeAdm")
    u3 = temp_users("EdgeMem1")
    u4 = temp_users("EdgeMem2")

    gid = client.post("/groups", headers=u1["headers"], json={"name": "Edge Group"}).json()["group"]["group_id"]
    _add_and_accept(gid, u1, u2, [u1])
    _add_and_accept(gid, u1, u3, [u1])
    _add_and_accept(gid, u1, u4, [u1])

    # Promote u2 to admin
    _set_online([u1["user_id"]])
    pv = client.post(
        f"/groups/{gid}/votes",
        headers=u1["headers"],
        json={"action_type": "promote_admin", "target_identifier": u2["user_id"]},
    ).json()["vote_id"]
    client.post(f"/groups/{gid}/votes/{pv}/cast", headers=u1["headers"], json={"decision": "approve"})

    # Start a pending vote while u2 is OFFLINE -> u1 has 100% weight alone; also start a vote while u2 is ONLINE
    _set_online([u1["user_id"], u2["user_id"]])
    demote_u2 = client.post(
        f"/groups/{gid}/votes",
        headers=u1["headers"],
        json={"action_type": "demote_admin", "target_identifier": u2["user_id"]},
    ).json()["vote_id"]

    # Start another pending vote (remove u4) while u2 is ONLINE
    rem_u4 = client.post(
        f"/groups/{gid}/votes",
        headers=u1["headers"],
        json={"action_type": "remove_member", "target_identifier": u4["user_id"]},
    ).json()["vote_id"]

    # Target admin (u2) MAY vote on demote_u2 (50% each)
    assert client.post(
        f"/groups/{gid}/votes/{demote_u2}/cast",
        headers=u2["headers"],
        json={"decision": "approve"},
    ).json()["status"] == "pending"
    # u1 also approves -> demote_u2 resolves and admin roster change cancels rem_u4!
    assert client.post(
        f"/groups/{gid}/votes/{demote_u2}/cast",
        headers=u1["headers"],
        json={"decision": "approve"},
    ).json()["status"] == "approved"

    votes_after = client.get(f"/groups/{gid}/members", headers=u1["headers"]).json()["votes"]
    rem_vote = next(v for v in votes_after if v["vote_id"] == rem_u4)
    assert rem_vote["status"] == "cancelled"

    # Now NO admins remain besides u1 (u2, u3, u4 are members). u1 leaves -> all 3 members vote equally!
    _set_online([])
    leave1 = client.post(f"/groups/{gid}/leave", headers=u1["headers"])
    assert leave1.json()["result"] == "election_started"

    details = client.get(f"/groups/{gid}/members", headers=u2["headers"]).json()
    ev1 = next(v for v in details["votes"] if v["action_type"] == "elect_main_admin" and v["status"] == "pending")
    assert len(ev1["eligible_voters"]) == 3

    # u2 votes for u3 (1/3), then u4 leaves -> eligible roster changes, election restarts with 2 voters!
    client.post(f"/groups/{gid}/votes/{ev1['vote_id']}/cast", headers=u2["headers"], json={"candidate_user_id": u3["user_id"]})
    assert client.post(f"/groups/{gid}/leave", headers=u4["headers"]).status_code == 200

    details2 = client.get(f"/groups/{gid}/members", headers=u2["headers"]).json()
    ev2 = next(v for v in details2["votes"] if v["action_type"] == "elect_main_admin" and v["status"] == "pending")
    assert ev2["vote_id"] != ev1["vote_id"]
    assert len(ev2["eligible_voters"]) == 2
    assert ev2["ballots"] == []

    # u3 leaves while paused -> only u2 remains, so u2 automatically becomes main_admin!
    leave3 = client.post(f"/groups/{gid}/leave", headers=u3["headers"])
    assert leave3.json()["result"] == "promoted_sole_member"
    d_u2 = client.get(f"/groups/{gid}/members", headers=u2["headers"]).json()
    assert d_u2["group"]["role"] == "main_admin"
    assert d_u2["group"]["membership_paused"] is False

    # Sole remaining member (main_admin u2) leaves -> group closes!
    leave_last = client.post(f"/groups/{gid}/leave", headers=u2["headers"])
    assert leave_last.json()["result"] == "closed"
    assert client.get(f"/groups/{gid}/members", headers=u2["headers"]).status_code == 404

