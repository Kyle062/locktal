CREATE TABLE IF NOT EXISTS chat_groups (
    group_id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    name VARCHAR(100) NOT NULL,
    created_by VARCHAR(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    membership_paused TINYINT(1) NOT NULL DEFAULT 0,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,

    PRIMARY KEY (group_id),
    KEY chat_groups_created_by_index (created_by),

    CONSTRAINT chat_groups_created_by_fk
        FOREIGN KEY (created_by) REFERENCES accounts (user_id)
        ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS group_members (
    group_id BIGINT UNSIGNED NOT NULL,
    user_id VARCHAR(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    role ENUM('main_admin', 'admin', 'member') NOT NULL DEFAULT 'member',
    min_visible_message_id BIGINT UNSIGNED NOT NULL DEFAULT 0,
    joined_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,

    PRIMARY KEY (group_id, user_id),
    KEY group_members_user_index (user_id),

    CONSTRAINT group_members_group_fk
        FOREIGN KEY (group_id) REFERENCES chat_groups (group_id)
        ON DELETE CASCADE,

    CONSTRAINT group_members_user_fk
        FOREIGN KEY (user_id) REFERENCES accounts (user_id)
        ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS group_messages (
    message_id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    group_id BIGINT UNSIGNED NOT NULL,
    sender_user_id VARCHAR(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    body MEDIUMTEXT NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,

    PRIMARY KEY (message_id),
    KEY group_messages_group_index (group_id, message_id),

    CONSTRAINT group_messages_group_fk
        FOREIGN KEY (group_id) REFERENCES chat_groups (group_id)
        ON DELETE CASCADE,

    CONSTRAINT group_messages_sender_fk
        FOREIGN KEY (sender_user_id) REFERENCES accounts (user_id)
        ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS group_votes (
    vote_id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    group_id BIGINT UNSIGNED NOT NULL,
    action_type ENUM(
        'add_member',
        'promote_admin',
        'demote_admin',
        'remove_member',
        'elect_main_admin'
    ) NOT NULL,
    target_user_id VARCHAR(32) CHARACTER SET ascii COLLATE ascii_bin NULL,
    proposed_by VARCHAR(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    status ENUM('pending', 'approved', 'rejected', 'cancelled') NOT NULL DEFAULT 'pending',
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    resolved_at TIMESTAMP NULL DEFAULT NULL,

    PRIMARY KEY (vote_id),
    KEY group_votes_group_status_index (group_id, status),

    CONSTRAINT group_votes_group_fk
        FOREIGN KEY (group_id) REFERENCES chat_groups (group_id)
        ON DELETE CASCADE,

    CONSTRAINT group_votes_proposer_fk
        FOREIGN KEY (proposed_by) REFERENCES accounts (user_id)
        ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS group_vote_eligibility (
    vote_id BIGINT UNSIGNED NOT NULL,
    user_id VARCHAR(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    role_at_start ENUM('main_admin', 'admin', 'member') NOT NULL,
    weight_num INT UNSIGNED NOT NULL,
    weight_den INT UNSIGNED NOT NULL,

    PRIMARY KEY (vote_id, user_id),

    CONSTRAINT group_vote_eligibility_vote_fk
        FOREIGN KEY (vote_id) REFERENCES group_votes (vote_id)
        ON DELETE CASCADE,

    CONSTRAINT group_vote_eligibility_user_fk
        FOREIGN KEY (user_id) REFERENCES accounts (user_id)
        ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS group_vote_ballots (
    vote_id BIGINT UNSIGNED NOT NULL,
    voter_user_id VARCHAR(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    decision ENUM('approve', 'reject', 'candidate') NOT NULL,
    share_history TINYINT(1) NOT NULL DEFAULT 0,
    candidate_user_id VARCHAR(32) CHARACTER SET ascii COLLATE ascii_bin NULL,
    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,

    PRIMARY KEY (vote_id, voter_user_id),

    CONSTRAINT group_vote_ballots_vote_fk
        FOREIGN KEY (vote_id) REFERENCES group_votes (vote_id)
        ON DELETE CASCADE,

    CONSTRAINT group_vote_ballots_voter_fk
        FOREIGN KEY (voter_user_id) REFERENCES accounts (user_id)
        ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS group_invitations (
    invitation_id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
    group_id BIGINT UNSIGNED NOT NULL,
    invited_user_id VARCHAR(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    invited_by VARCHAR(32) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    vote_id BIGINT UNSIGNED NULL,
    share_history TINYINT(1) NOT NULL DEFAULT 0,
    status ENUM('pending', 'accepted', 'declined', 'cancelled') NOT NULL DEFAULT 'pending',
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    responded_at TIMESTAMP NULL DEFAULT NULL,

    PRIMARY KEY (invitation_id),
    KEY group_invitations_user_index (invited_user_id, status),
    KEY group_invitations_group_index (group_id, status),

    CONSTRAINT group_invitations_group_fk
        FOREIGN KEY (group_id) REFERENCES chat_groups (group_id)
        ON DELETE CASCADE,

    CONSTRAINT group_invitations_user_fk
        FOREIGN KEY (invited_user_id) REFERENCES accounts (user_id)
        ON DELETE CASCADE,

    CONSTRAINT group_invitations_inviter_fk
        FOREIGN KEY (invited_by) REFERENCES accounts (user_id)
        ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
