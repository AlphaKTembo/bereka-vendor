"use client";

import { UserPlus } from "lucide-react";
import { useState } from "react";
import { PageSkeleton } from "@/components/shell";
import { Badge, Button, Card, Chips, Drawer, EmptyState, Field, PageHeader, inputClass } from "@/components/ui";
import { formatDate } from "@/lib/format";
import { inviteMember, patchMember, usePortal } from "@/lib/store";
import type { Role } from "@/lib/types";

// Working assumption for what each role can do; confirm against the backend.
const roles: Record<Role, { label: string; can: string }> = {
  owner: { label: "Owner", can: "Everything, including the team and payouts" },
  manager: { label: "Manager", can: "Orders, menu, offers and insights" },
  staff: { label: "Staff", can: "Orders and item availability only" },
};

function InviteDrawer({ onClose }: { onClose: () => void }) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [position, setPosition] = useState("");
  const [role, setRole] = useState<Role>("staff");
  const valid = name.trim() !== "" && /^\S+@\S+\.\S+$/.test(email);

  return (
    <Drawer
      open
      onClose={onClose}
      title="Invite a team member"
      footer={
        <Button
          variant="primary"
          className="flex-1"
          disabled={!valid}
          onClick={() => {
            inviteMember({ name: name.trim(), email: email.trim(), position: position.trim(), role });
            onClose();
          }}
        >
          Send invite
        </Button>
      }
    >
      <div className="space-y-4">
        <Field label="Full name">
          <input className={inputClass} value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
        <Field label="Email">
          <input className={inputClass} type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
        </Field>
        <Field label="Position (optional)">
          <input
            className={inputClass}
            placeholder="e.g. Kitchen, Front counter"
            value={position}
            onChange={(e) => setPosition(e.target.value)}
          />
        </Field>
        <fieldset>
          <legend className="mb-2 text-sm font-medium">Role</legend>
          <div className="space-y-2">
            {(Object.keys(roles) as Role[]).map((key) => (
              <label key={key} className="flex items-start gap-3 rounded-lg border border-line p-3 text-sm">
                <input
                  type="radio"
                  name="role"
                  className="mt-0.5 h-4 w-4 accent-[var(--brand)]"
                  checked={role === key}
                  onChange={() => setRole(key)}
                />
                <span>
                  <span className="block font-medium">{roles[key].label}</span>
                  <span className="block text-muted">{roles[key].can}</span>
                </span>
              </label>
            ))}
          </div>
        </fieldset>
      </div>
    </Drawer>
  );
}

export default function TeamPage() {
  const portal = usePortal();
  const [filter, setFilter] = useState<"active" | "blocked">("active");
  const [inviting, setInviting] = useState(false);
  if (!portal) return <PageSkeleton />;

  const active = portal.team.filter((m) => !m.blocked);
  const blocked = portal.team.filter((m) => m.blocked);
  const list = filter === "active" ? active : blocked;
  const activeOwners = active.filter((m) => m.role === "owner").length;

  return (
    <>
      <PageHeader
        title="Team"
        subtitle="The people who can sign in to this restaurant. Invite someone, change what they can do, or block their access."
        actions={
          <Button variant="primary" onClick={() => setInviting(true)}>
            <UserPlus size={16} />
            Invite someone
          </Button>
        }
      />

      <div className="mb-4">
        <Chips
          label="Filter team"
          value={filter}
          onChange={setFilter}
          options={[
            { value: "active", label: "Active", count: active.length },
            { value: "blocked", label: "Blocked", count: blocked.length },
          ]}
        />
      </div>

      {list.length === 0 ? (
        <EmptyState title={filter === "active" ? "No active members" : "Nobody is blocked"} />
      ) : (
        <Card>
          <ul className="divide-y divide-line">
            {list.map((member) => {
              // Never let the last owner be demoted or blocked.
              const lastOwner = member.role === "owner" && !member.blocked && activeOwners === 1;
              return (
                <li key={member.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-surface-2 text-sm font-semibold text-muted">
                    {member.name.slice(0, 1).toUpperCase()}
                  </span>
                  <div className="min-w-0 flex-1 basis-48">
                    <p className="flex flex-wrap items-center gap-2 text-sm font-medium">
                      {member.name}
                      {member.position && <span className="font-normal text-muted">{member.position}</span>}
                      {member.blocked && <Badge tone="danger">Blocked</Badge>}
                    </p>
                    <p className="truncate text-sm text-muted">
                      {member.email} · joined {formatDate(member.joinedAt)}
                    </p>
                  </div>
                  <select
                    aria-label={`Role for ${member.name}`}
                    className={inputClass + " w-32"}
                    value={member.role}
                    disabled={lastOwner || member.blocked}
                    onChange={(e) => patchMember(member.id, { role: e.target.value as Role })}
                  >
                    {(Object.keys(roles) as Role[]).map((key) => (
                      <option key={key} value={key}>
                        {roles[key].label}
                      </option>
                    ))}
                  </select>
                  <Button
                    variant={member.blocked ? "secondary" : "danger"}
                    disabled={lastOwner}
                    title={lastOwner ? "A restaurant needs at least one owner" : undefined}
                    onClick={() => patchMember(member.id, { blocked: !member.blocked })}
                  >
                    {member.blocked ? "Unblock" : "Block"}
                  </Button>
                </li>
              );
            })}
          </ul>
        </Card>
      )}

      <Card className="mt-4 p-4">
        <h2 className="text-sm font-semibold">What each role can do</h2>
        <dl className="mt-2 space-y-1 text-sm">
          {(Object.keys(roles) as Role[]).map((key) => (
            <div key={key} className="flex gap-2">
              <dt className="w-20 shrink-0 font-medium">{roles[key].label}</dt>
              <dd className="text-muted">{roles[key].can}</dd>
            </div>
          ))}
        </dl>
      </Card>

      {inviting && <InviteDrawer onClose={() => setInviting(false)} />}
    </>
  );
}
