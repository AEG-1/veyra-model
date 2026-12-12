#!/usr/bin/env python3
"""Read-only privacy scan of the existing WP-A Parquet payload.

Only aggregate counts and sanitized schema paths are emitted. Raw source values
are never logged, returned or written to the review receipt.
"""
from __future__ import annotations

import argparse
from collections import Counter
import hashlib
import ipaddress
import json
import re
import sys
from pathlib import Path
from typing import Any

PINNED_ARCHIVE_SHA256 = "0d4cce1d2e396dd41f06b1b74aa61ac49d09a54af5e13e44f5a3f5a3a3be0053"
PINNED_MANIFEST_SHA256 = "4f9e147ec334d98366c25b2461c15ab15496c2bc482a28cd3f3addf008726f72"
PINNED_SOURCE_RUN_ID = 47816824681
PINNED_SOURCE_HEAD_SHA = "b517c73391f62faa79464558abb8dbaeb3dc956a"
FAMILIES = ("logs", "matches", "turns", "raw", "misc")
RAW_VALUE_COLUMNS = (
    "original_json", "event_timestamp_raw", "event_timestamp_raw_json",
    "version_raw", "version_value_json",
)

DYNAMIC_KEY_RE = re.compile(
    r"^(?:\d{6,}|[0-9a-fA-F-]{24,}|"
    r"(?:user|account|player|enemy|ally|attacker|defender)[:_-].+|"
    r"(?:match|turn|team|room|session)[:_-](?:\d{3,}|[0-9a-fA-F-]{12,}))$",
    re.IGNORECASE,
)
CREDENTIAL_KEY_RE = re.compile(
    r"^(?:password|passwd|pwd|secret|authorization|auth|cookie|csrf|"
    r"access[_-]?token|refresh[_-]?token|api[_-]?key|api_secret|credential|bearer|token|"
    r"auth[_-]?token|oauth[_-]?token|session[_-]?token|id[_-]?token|csrf[_-]?token|"
    r"client[_-]?secret|private[_-]?key|ssh[_-]?key|signing[_-]?key|"
    r"secret[_-]?key|session[_-]?key|encryption[_-]?key|mfa[_-]?secret|"
    r"totp[_-]?secret|recovery[_-]?codes?)$",
    re.IGNORECASE,
)
PERSONAL_KEY_RE = re.compile(
    r"^(?:email|e_mail|email_address|user_email|contact_email|phone|phone_number|"
    r"telephone|ip|ip_address|address|postal_code|real_name|full_name|display_name|"
    r"first_name|last_name|dob|birth_date|birthdate|date_of_birth|dateofbirth|"
    r"ssn|social_security_number|socialsecuritynumber|national_id|nationalid|"
    r"passport_number|passportnumber|passport_no|driver_license|drivers_license|"
    r"driver_license_number|drivers_license_number|license_number|"
    r"credit_card_number|creditcardnumber|bank_account_number|bankaccountnumber|"
    r"tax_id|taxpayer_id)$",
    re.IGNORECASE,
)
IDENTIFIER_KEY_RE = re.compile(
    r"^(?:username|user_name|user_id|userid|account_id|accountid|"
    r"player_id|playerid|character_id|characterid|match_id|matchid|"
    r"session_id|sessionid|my_key|mykey|npc_id|team_id|turn_id|actor_id|target_id|"
    r"uuid|device_id|deviceid|"
    r"client_id|clientid)$",
    re.IGNORECASE,
)
EMAIL_RE = re.compile(r"(?i)\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b")
URL_RE = re.compile(r"(?i)\b(?:https?://|www\.)[^\s\"'<>]+")
JWT_RE = re.compile(r"\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b")
BEARER_RE = re.compile(r"(?i)\bbearer\s+[A-Za-z0-9._~+/-]{12,}={0,2}")
SECRET_ASSIGNMENT_RE = re.compile(
    r"(?i)\b(?:password|passwd|secret|private[_-]?key|ssh[_-]?key|signing[_-]?key|"
    r"secret[_-]?key|session[_-]?key|encryption[_-]?key|mfa[_-]?secret|"
    r"totp[_-]?secret|recovery[_-]?code|access[_-]?token|refresh[_-]?token|"
    r"api[_-]?key|api_secret|csrf|auth[_-]?token|oauth[_-]?token|"
    r"session[_-]?token|id[_-]?token|client[_-]?secret|token)\s*[:=]\s*[^\s,;]{6,}"
)
IPV4_CANDIDATE_RE = re.compile(r"(?<![0-9.])(?:\d{1,3}\.){3}\d{1,3}(?![0-9.])")
IPV6_CANDIDATE_RE = re.compile(
    r"(?<![0-9A-Fa-f:.])(?:[0-9A-Fa-f]{0,4}:){2,7}[0-9A-Fa-f]{0,4}"
    r"(?:%[0-9A-Za-z_.-]+)?(?![0-9A-Fa-f:.])"
)
URL_QUERY_SECRET_RE = re.compile(
    r"(?i)[?&](?:token|auth|authToken|authorization|access_token|accessToken|"
    r"refresh_token|refreshToken|oauth_token|oauthToken|session_token|sessionToken|"
    r"id_token|idToken|csrf_token|csrfToken|api_key|apiKey|client_secret|clientSecret)=([^&#\s]+)"
)


class PrivacyAuditError(ValueError):
    """Raised when the existing corpus cannot be completely and safely scanned."""


def sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with Path(path).open("rb") as stream:
        for chunk in iter(lambda: stream.read(8 * 1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


# Only known static schema field names can appear in receipt paths.
# Unknown object keys are replaced regardless of length or parent container.
STATIC_SCHEMA_KEYS = frozenset("""aHpAfter aHpBefore actor actorCls actorLvl actorSide actor_cleric_passive_heal actor_damage_taken_multiplier actor_exchange_damage_multiplier actual_healed advanced_class_id advanced_class_name advanced_class_slug advanced_damage_base_to_target advanced_effect_json advanced_effect_key advanced_resource advanced_resource_max advanced_resource_name advanced_retaliation_score_advantage advanced_retaliation_score_attacker advanced_retaliation_score_defender advanced_retaliation_score_winner advanced_retaliation_uses_own_stats advanced_skill_id after after_exchange_buff_self_damage after_exchange_buff_target_damage after_global_multiplier_self_damage after_global_multiplier_target_damage after_outgoing_self_damage after_outgoing_target_damage after_power_slash_self_damage after_power_slash_target_damage after_turn_bonus_self_damage after_turn_bonus_target_damage alive ally amount_text armor_penetration_core_ignored armor_penetration_eq_ignored armor_penetration_pct armor_penetration_pet_ignored atkBase atkBuffPct atkEff atkScore atkSlotPct att attComp attackLogs attack_core_base attack_core_before_live_buffs attack_core_effective attack_core_legacy_bonus attack_core_used attack_live_bonus attack_notes attack_skill_buff_pct attack_slot_buff_pct auto auto_play back backBase backIn back_stab_armor_penetration_pct bad balanced_damage_base base baseDmg base_shield_rate before blocked buff_rate can_act can_toggle_auto caravan_auto_play clash_retaliation_token_multiplier cleric_passive_disabled_mirror cls combat_outgoing_multiplier comps consumed_before_gain content context_id context_type cooldown_own_turns cost cost_base cost_multiplier cost_scaled counter_multiplier counts crit critChance critMult critical_chance critical_multiplier critical_triggered curse d damage damage_before_shield damage_dealt damage_input damage_mult datetime dealt def defBase defBuffPct defComp defEff defScore defSlotPct defense_core_base defense_core_before_live_buffs defense_core_effective defense_core_legacy_bonus defense_live_bonus defense_notes defense_skill_buff_pct defense_slot_buff_pct derived details done dt duration_full_turns duration_turns effect effect_badge effect_id effects ended endedAt enemy eqAtk eqDef equipment_attack equipment_attack_base equipment_attack_legacy_bonus equipment_defense equipment_defense_base equipment_defense_legacy_bonus exchange_advantage_score exchange_attacker_attack_core exchange_attacker_defense_core exchange_attacker_equipment_attack exchange_attacker_equipment_defense exchange_attacker_pet_attack_raw_total exchange_attacker_pet_defense_raw_total exchange_attacker_score exchange_defender_attack_core exchange_defender_defense_core_raw exchange_defender_defense_core_used exchange_defender_equipment_attack exchange_defender_equipment_defense_raw exchange_defender_equipment_defense_used exchange_defender_pet_attack_raw_total exchange_defender_pet_defense_raw_total exchange_defender_pet_defense_used_total exchange_defender_score exchange_self_damage_base exchange_target_damage_after_skill exchange_target_damage_base exchange_winner extra fast_enemy_turns finished firstSeen fixedMiss flat_bonus followup formula free_token_chance free_token_proc full fully_player_controlled fx globalMult global_damage_multiplier has_heal_skill has_revive_skill heal_amount heal_rate healed healing_reduction hp hpMax hp_after hp_before hp_max icon id ignore_shield image in_match is_party_leader is_spectator is_support_followup k key kind kuraihong_pvp_damage_rate l label ladder_type lastTurnNo last_log_id live loadout logId logs logsComplete logsSeen lvl main_hit_damage match matchId matches matchup max maxFound max_hp_rate me migrated min miss missing mode model modelRecord mult myKey mySide myTurn n nMatches name new_logs next_match_id next_match_url npc_id num_in_formation oathshield_remaining ok opp outgoing_damage_reduction outgoing_multiplier page party_auto_play petAtk petDef pet_attack_base pet_attack_contribution pet_attack_contribution_base pet_attack_contribution_legacy_bonus pet_attack_legacy_bonus_raw pet_attack_raw_total pet_defense_base pet_defense_contribution pet_defense_contribution_base pet_defense_contribution_legacy_bonus pet_defense_legacy_bonus_raw pet_defense_raw_total players_by_num poison_healing_reduction_active poisoner_instinct_chance post_hit_effect power23_hunter_proc_bonus power23_proc_bonus power_slash_multiplier pre pre_critical_self_damage pre_critical_target_damage pre_outgoing_self_damage pre_outgoing_target_damage proc_chance rarity rate raw raw_heal raw_tick_damage ready_owner_turn recipient_max_hp requires_full_resource res resCost resMax resource resource_cost result resume resumed retalMult retaliation_base retaliation_critical_chance retaliation_critical_multiplier retaliation_critical_triggered retaliation_rate retaliation_token_multiplier revive_hp revive_rate reward reward_summary rewards role roster s scoreRatio scoreWin score_attacker_attack_core score_attacker_equipment_attack score_defender_defense_core score_defender_equipment_defense season_match secondsLeft seconds_left self_blocked self_damage_dealt self_damage_input sessionId shield shield_after shield_before shield_capacity shield_duration_full_turns shield_rate shield_value show side skill skillExtra skillId skillMult skill_cost_base skill_cost_effective skill_cost_multiplier skill_cost_scaled skill_exchange_multiplier skill_extra_damage skill_numeric_id skills skillsSig slot solo_control_mode solo_rate_multiplier source source_max_hp source_name source_skill sovereign_reprisal_followup splash_damage_base splash_damage_input splash_ratio sq src stacks state status stunned sum support_followup support_source_skill_name t tHpAfter tHpBefore taken target targetCls targetLvl targetSide target_blocked target_count target_damage_dealt target_damage_input target_damage_taken_multiplier target_exchange_damage_multiplier target_hp_max target_poisoned_before_exchange team_id teams template_numbers text tick_damage_preview tick_max_hp_rate title tok tokens true_critical_hit true_critical_penetration_pct true_critical_pet_def_ignored true_critical_streak turn turnBonus turnNo turnSeenTs turn_bonus_interval turn_bonus_multiplier turn_bonus_steps turn_no turns turns_left type units url userId username v ver viewer vs w watchEnd watched winner winner_side""".split()) | frozenset({"team", "players"})


def normalize_key(key: str) -> str:
    return re.sub(r"(?<=[a-z0-9])(?=[A-Z])", "_", key.strip()).replace("-", "_").casefold()


def safe_component(key: Any) -> str:
    text = str(key)
    if (
        DYNAMIC_KEY_RE.fullmatch(text)
        or text not in STATIC_SCHEMA_KEYS
        or not re.fullmatch(r"[A-Za-z_][A-Za-z0-9_-]{0,63}", text)
        or "@" in text
    ):
        return "{redacted_key}"
    return text

def key_category(key: str, path: str) -> str | None:
    normalized = normalize_key(key)
    if CREDENTIAL_KEY_RE.fullmatch(normalized):
        return "credential_like_field"
    if PERSONAL_KEY_RE.fullmatch(normalized):
        return "personal_data_field"
    if IDENTIFIER_KEY_RE.fullmatch(normalized):
        return "identifier_field"
    if normalized in {"matchid", "sessionid", "mykey"}:
        return "match_or_session_identifier"
    if normalized in {"username", "user", "opp", "opponent"}:
        return "participant_label_or_identifier"
    # Context is structural: match whole sanitized path segments, never
    # substrings such as "me" inside "metadata" or "some_metadata".
    participant_segments = frozenset({
        "roster", "player", "players", "players_by_num", "viewer", "actor", "target",
        "me", "turn", "units", "team", "teams", "opponent", "ally", "enemy",
    })
    path_segments = {
        segment[:-2] if segment.endswith(("[]", "{}")) else segment
        for segment in path.casefold().split(".")
    }
    participant_context = not path_segments.isdisjoint(participant_segments)
    if normalized == "name" and participant_context:
        return "participant_label_or_identifier"
    if normalized in {"key", "id"} and participant_context:
        return "participant_identifier"
    if normalized in {"src", "url"}:
        return "source_or_url_reference"
    return None


def add_pattern_counts(
    value: str, family: str, counts: Counter, *, path: str = ""
) -> None:
    if EMAIL_RE.search(value):
        counts[(family, "email_address_pattern")] += 1
    if JWT_RE.search(value):
        counts[(family, "jwt_like_pattern")] += 1
    if BEARER_RE.search(value):
        counts[(family, "bearer_credential_pattern")] += 1
    if SECRET_ASSIGNMENT_RE.search(value):
        counts[(family, "secret_assignment_pattern")] += 1
    if URL_QUERY_SECRET_RE.search(value):
        counts[(family, "url_query_credential_pattern")] += 1
    if URL_RE.search(value):
        counts[(family, "url_pattern")] += 1

    # Dotted numeric game versions such as 0.5.3.0 are not IPv4 addresses.
    # Preserve IP detection elsewhere, but skip version-valued fields/columns.
    leaf = path.rsplit(".", 1)[-1].casefold() if path else ""
    if leaf not in {"ver", "version", "version_raw", "version_value_json"}:
        for candidate in IPV4_CANDIDATE_RE.findall(value):
            try:
                ipaddress.ip_address(candidate)
            except ValueError:
                continue
            counts[(family, "ipv4_address_pattern")] += 1
        for candidate in IPV6_CANDIDATE_RE.findall(value):
            try:
                ipaddress.ip_address(candidate)
            except ValueError:
                continue
            counts[(family, "ipv6_address_pattern")] += 1


def audit_value_tree(
    value: Any,
    *,
    family: str,
    path: str,
    key_counts: Counter,
    pattern_counts: Counter,
) -> None:
    if isinstance(value, dict):
        for raw_key, child in value.items():
            component = safe_component(raw_key)
            is_dynamic_key = component == "{redacted_key}"
            child_path = f"{path}.{component}" if path else component
            category = key_category(str(raw_key), child_path)
            if category:
                key_counts[(family, child_path, category)] += 1
            if is_dynamic_key:
                key_counts[(
                    family,
                    f"{path}.{{redacted_key}}" if path else "{redacted_key}",
                    "dynamic_identifier_key",
                )] += 1
            audit_value_tree(
                child, family=family, path=child_path,
                key_counts=key_counts, pattern_counts=pattern_counts,
            )
        return
    if isinstance(value, list):
        for child in value:
            audit_value_tree(
                child, family=family, path=f"{path}[]",
                key_counts=key_counts, pattern_counts=pattern_counts,
            )
        return
    if isinstance(value, str):
        add_pattern_counts(value, family, pattern_counts, path=path)


def audit_raw_privacy(artifact_dir: Path) -> dict[str, Any]:
    artifact_dir = Path(artifact_dir)
    manifest_path = artifact_dir / "manifest.json"
    if not manifest_path.is_file():
        raise PrivacyAuditError("Full-corpus artifact is missing manifest.json")
    manifest_sha256 = sha256_file(manifest_path)
    if manifest_sha256 != PINNED_MANIFEST_SHA256:
        raise PrivacyAuditError("Manifest SHA-256 differs from the pinned report receipt")
    try:
        manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    except (UnicodeDecodeError, json.JSONDecodeError) as error:
        raise PrivacyAuditError("manifest.json is not valid UTF-8 JSON") from error
    archive = manifest.get("archive", {})
    if archive.get("sha256") != PINNED_ARCHIVE_SHA256:
        raise PrivacyAuditError("Artifact does not reference the pinned source archive")
    parquet_meta = manifest.get("parquet", {})
    totals = manifest.get("totals", {})
    family_totals = totals.get("family_counts", {})
    if set(parquet_meta) != set(FAMILIES) or set(family_totals) != set(FAMILIES):
        raise PrivacyAuditError("Family Parquet or row-count inventory is incomplete")

    import pyarrow.parquet as pq

    key_counts: Counter = Counter()
    pattern_counts: Counter = Counter()
    family_rows: dict[str, int] = {}
    raw_column_rows: dict[str, dict[str, int]] = {}
    total_rows = 0

    for family in FAMILIES:
        info = parquet_meta[family]
        path_name = info.get("path")
        if not isinstance(path_name, str) or Path(path_name).name != path_name:
            raise PrivacyAuditError(f"{family}: unsafe Parquet path")
        parquet_path = artifact_dir / path_name
        if not parquet_path.is_file():
            raise PrivacyAuditError(f"{family}: Parquet file is missing")
        if parquet_path.stat().st_size != info.get("bytes") or sha256_file(parquet_path) != info.get("sha256"):
            raise PrivacyAuditError(f"{family}: Parquet size/SHA-256 mismatch")
        parquet_file = pq.ParquetFile(parquet_path)
        expected_rows = family_totals[family]
        if parquet_file.metadata.num_rows != expected_rows or info.get("rows") != expected_rows:
            raise PrivacyAuditError(f"{family}: Parquet rows do not match manifest")
        columns = set(parquet_file.schema_arrow.names)
        missing_columns = sorted(set(RAW_VALUE_COLUMNS) - columns)
        if missing_columns:
            raise PrivacyAuditError(
                f"{family}: expected raw columns are missing: {', '.join(missing_columns)}"
            )
        selected = list(RAW_VALUE_COLUMNS)
        column_nonempty = {name: 0 for name in selected}
        row_count = 0

        for batch in parquet_file.iter_batches(batch_size=16384, columns=selected):
            arrays = {
                name: batch.column(batch.schema.get_field_index(name)).to_pylist()
                for name in selected
            }
            for row_index, original_json in enumerate(arrays["original_json"]):
                row_count += 1
                if not isinstance(original_json, str):
                    raise PrivacyAuditError(f"{family}: original_json is not a string")
                try:
                    record = json.loads(original_json)
                except json.JSONDecodeError as error:
                    raise PrivacyAuditError(
                        f"{family}: malformed original_json during privacy scan"
                    ) from error
                audit_value_tree(
                    record, family=family, path="",
                    key_counts=key_counts, pattern_counts=pattern_counts,
                )
                for column_name, values in arrays.items():
                    value = values[row_index]
                    if value is not None and value != "":
                        column_nonempty[column_name] += 1
                    if isinstance(value, str) and column_name != "original_json":
                        add_pattern_counts(value, family, pattern_counts, path=column_name)

        if row_count != expected_rows:
            raise PrivacyAuditError(f"{family}: not every Parquet row was privacy-scanned")
        family_rows[family] = row_count
        raw_column_rows[family] = column_nonempty
        total_rows += row_count

    if total_rows != totals.get("valid_rows"):
        raise PrivacyAuditError("Privacy scan row total does not match corpus total")

    safe_key_findings = [
        {"family": family, "path": path, "category": category, "occurrences": count}
        for (family, path, category), count in sorted(
            key_counts.items(), key=lambda item: (item[0][0], item[0][1], item[0][2])
        )
    ]
    safe_pattern_findings = [
        {"family": family, "pattern": pattern, "occurrences": count}
        for (family, pattern), count in sorted(pattern_counts.items())
    ]

    credential_hits = sum(
        item["occurrences"] for item in safe_key_findings
        if item["category"] == "credential_like_field"
    ) + sum(
        item["occurrences"] for item in safe_pattern_findings
        if item["pattern"] in {"jwt_like_pattern", "bearer_credential_pattern", "secret_assignment_pattern", "url_query_credential_pattern"}
    )
    personal_hits = sum(
        item["occurrences"] for item in safe_key_findings
        if item["category"] == "personal_data_field"
    ) + sum(
        item["occurrences"] for item in safe_pattern_findings
        if item["pattern"] in {"email_address_pattern", "ipv4_address_pattern", "ipv6_address_pattern"}
    )
    identifier_hits = sum(
        item["occurrences"] for item in safe_key_findings
        if item["category"] in {
            "identifier_field", "match_or_session_identifier",
            "participant_label_or_identifier", "participant_identifier",
            "dynamic_identifier_key", "source_or_url_reference",
        }
    ) + sum(
        item["occurrences"] for item in safe_pattern_findings
        if item["pattern"] == "url_pattern"
    )

    if credential_hits:
        status = "BLOCKED_CREDENTIAL_LIKE_FIELDS_OR_VALUES_PRESENT"
    elif personal_hits:
        status = "BLOCKED_PERSONAL_DATA_FIELDS_OR_VALUES_PRESENT"
    elif identifier_hits:
        status = "REVIEW_REQUIRED_IDENTIFIER_OR_PARTICIPANT_FIELDS_PRESENT"
    else:
        status = "NO_KNOWN_HIGH_RISK_PATTERN_DETECTED_HUMAN_REVIEW_REQUIRED"

    return {
        "schema": "veyra.historical_pvp_parquet_privacy_review.v1",
        "status": status,
        "source_run_id": PINNED_SOURCE_RUN_ID,
        "source_head_sha": PINNED_SOURCE_HEAD_SHA,
        "source_archive_sha256": archive["sha256"],
        "parser_manifest_sha256": manifest_sha256,
        "rows_scanned": total_rows,
        "family_rows": family_rows,
        "raw_columns_scanned": selected_column_union(RAW_VALUE_COLUMNS, raw_column_rows),
        "raw_column_nonempty_rows_by_family": raw_column_rows,
        "field_key_finding_count": len(safe_key_findings),
        "field_key_findings_truncated": False,
        "field_key_findings": safe_key_findings,
        "value_pattern_findings": safe_pattern_findings,
        "credential_like_occurrences": credential_hits,
        "personal_data_like_occurrences": personal_hits,
        "identifier_or_participant_occurrences": identifier_hits,
        "raw_values_emitted": False,
        "limitations": [
            "Heuristic privacy screening is not a proof of anonymity.",
            "Only sanitized field paths and aggregate counts are emitted; raw source values are never emitted.",
            "Participant labels and opaque identifiers require human distribution review.",
            "This audit does not alter, redact, classify or rewrite Parquet rows.",
        ],
        "public_release_decision": "NOT_AUTHORIZED_BY_AUTOMATED_SCAN",
    }


def selected_column_union(candidates: tuple[str, ...], by_family: dict[str, dict[str, int]]) -> list[str]:
    selected = set()
    for columns in by_family.values():
        selected.update(columns)
    return [name for name in candidates if name in selected]


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--artifact-dir", required=True, type=Path)
    parser.add_argument("--output", required=True, type=Path)
    args = parser.parse_args()
    try:
        result = audit_raw_privacy(args.artifact_dir)
        args.output.parent.mkdir(parents=True, exist_ok=True)
        args.output.write_text(
            json.dumps(result, indent=2, sort_keys=True) + "\n", encoding="utf-8"
        )
    except (PrivacyAuditError, OSError) as error:
        print(f"Privacy audit failed: {error}", file=sys.stderr)
        return 1
    print(
        f"Scanned {result['rows_scanned']} Parquet rows; "
        f"credential-like={result['credential_like_occurrences']}, "
        f"personal-data-like={result['personal_data_like_occurrences']}, "
        f"identifier/participant={result['identifier_or_participant_occurrences']}. "
        "No raw values emitted."
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
