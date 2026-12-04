<script lang="ts">
  import AdminHead from './AdminHead.svelte';
  import StateMessage from '../StateMessage.svelte';
  import { Users, Plus, Pencil, Check, X, Trash2, ChevronDown, Search } from 'lucide-svelte';
  import { store, fetchAdminGroups, fetchAdminUsers, fetchGroupMembers, createGroup, updateGroup, removeGroup, addGroupMember, removeGroupMember, setUserRole } from '../../store.svelte';
  import type { Group, GroupUser, GroupMember } from '../../types';
  import Avatar from '../Avatar.svelte';
  import PrimaryGroupBadge from '../PrimaryGroupBadge.svelte';

  let groups = $state<Group[]>([]);
  let allUsers = $state<GroupUser[]>([]);
  let allUsersLoaded = $state(false);
  let usersLoading = $state(false);
  let groupsLoading = $state(false);
  let groupsError = $state('');
  let newGroupName = $state('');
  let groupBusy = $state(false);
  let editingGroupId = $state<number | null>(null);
  let editingGroupName = $state('');
  let pickerGroupId = $state<number | null>(null);
  let pickerQuery = $state('');
  let pickerExpanded = $state(false);
  // 펼침 상태 — 기본 접힘 — 펼친 그룹만 members fetch
  let expanded = $state<Record<number, boolean>>({});
  let membersCache = $state<Record<number, GroupMember[]>>({});
  let membersLoading = $state<Record<number, boolean>>({});

  async function loadGroups() {
    groupsLoading = true;
    groupsError = '';
    try {
      const data = await fetchAdminGroups();
      groups = data.groups;
    } catch (e) {
      groupsError = e instanceof Error ? e.message : '그룹을 불러오지 못했어요.';
    } finally {
      groupsLoading = false;
    }
  }

  async function toggleGroup(id: number) {
    const next = !expanded[id];
    expanded = { ...expanded, [id]: next };
    if (next && !membersCache[id] && !membersLoading[id]) {
      membersLoading = { ...membersLoading, [id]: true };
      try {
        const members = await fetchGroupMembers(id);
        membersCache = { ...membersCache, [id]: members };
      } catch (e) {
        groupsError = e instanceof Error ? e.message : '멤버 목록을 불러오지 못했어요.';
      } finally {
        const { [id]: _, ...rest } = membersLoading;
        membersLoading = rest;
      }
    }
  }

  async function refreshGroupMembers(id: number) {
    try {
      const members = await fetchGroupMembers(id);
      membersCache = { ...membersCache, [id]: members };
    } catch (e) {
      groupsError = e instanceof Error ? e.message : '멤버 목록을 불러오지 못했어요.';
    }
  }

  async function addGroup() {
    const name = newGroupName.trim();
    if (!name) return;
    groupBusy = true;
    groupsError = '';
    try {
      await createGroup(name);
      newGroupName = '';
      await loadGroups();
    } catch (e) {
      groupsError = e instanceof Error ? e.message : '그룹 추가에 실패했어요.';
    } finally {
      groupBusy = false;
    }
  }

  async function saveGroupName(id: number) {
    const name = editingGroupName.trim();
    if (!name) return;
    groupBusy = true;
    groupsError = '';
    try {
      await updateGroup(id, name);
      editingGroupId = null;
      await loadGroups();
    } catch (e) {
      groupsError = e instanceof Error ? e.message : '그룹 수정에 실패했어요.';
    } finally {
      groupBusy = false;
    }
  }

  async function deleteGroup(id: number) {
    groupBusy = true;
    groupsError = '';
    try {
      await removeGroup(id);
      const { [id]: _, ...rest } = expanded;
      expanded = rest;
      const { [id]: __, ...restMembers } = membersCache;
      membersCache = restMembers;
      await loadGroups();
    } catch (e) {
      groupsError = e instanceof Error ? e.message : '그룹 삭제에 실패했어요.';
    } finally {
      groupBusy = false;
    }
  }

  async function addMember(groupId: number, userId: number) {
    groupBusy = true;
    groupsError = '';
    try {
      await addGroupMember(groupId, userId);
      pickerGroupId = null;
      pickerQuery = '';
      pickerExpanded = false;
      await loadGroups();
      await refreshGroupMembers(groupId);
    } catch (e) {
      groupsError = e instanceof Error ? e.message : '멤버 추가에 실패했어요.';
    } finally {
      groupBusy = false;
    }
  }

  async function removeMember(groupId: number, userId: number) {
    groupBusy = true;
    groupsError = '';
    try {
      await removeGroupMember(groupId, userId);
      await loadGroups();
      await refreshGroupMembers(groupId);
    } catch (e) {
      groupsError = e instanceof Error ? e.message : '멤버 삭제에 실패했어요.';
    } finally {
      groupBusy = false;
    }
  }

  async function changeRole(userId: number, role: string) {
    groupBusy = true;
    groupsError = '';
    try {
      await setUserRole(userId, role);
      await loadGroups();
      // 현재 펼친 그룹들의 멤버 역할도 다시 받아오기
      for (const gid of Object.keys(expanded).map(Number)) {
        if (expanded[gid]) await refreshGroupMembers(gid);
      }
    } catch (e) {
      groupsError = e instanceof Error ? e.message : '역할 변경에 실패했어요.';
    } finally {
      groupBusy = false;
    }
  }

  function groupMembers(groupId: number): GroupMember[] {
    return membersCache[groupId] ?? [];
  }

  function availableUsers(groupId: number) {
    const members = groupMembers(groupId);
    const membersSet = new Set(members.map((m) => m.userId));
    return allUsers.filter((u) => !membersSet.has(u.id));
  }

  function filteredUsers(groupId: number) {
    const q = pickerQuery.trim().toLowerCase();
    const available = availableUsers(groupId);
    if (!q) return available;
    return available.filter((u) => u.name.toLowerCase().includes(q) || u.username.toLowerCase().includes(q));
  }

  function shownUsers(groupId: number) {
    const filtered = filteredUsers(groupId);
    if (pickerExpanded || pickerQuery.trim()) return filtered;
    return filtered.slice(0, 3);
  }

  async function togglePicker(groupId: number) {
    if (pickerGroupId === groupId) {
      pickerGroupId = null;
      pickerQuery = '';
      pickerExpanded = false;
      return;
    }
    pickerGroupId = groupId;
    pickerQuery = '';
    pickerExpanded = false;
    if (!allUsersLoaded) {
      usersLoading = true;
      try {
        allUsers = await fetchAdminUsers();
        allUsersLoaded = true;
      } catch (e) {
        groupsError = e instanceof Error ? e.message : '유저 목록을 불러오지 못했어요.';
      } finally {
        usersLoading = false;
      }
    }
  }

  $effect(() => {
    void loadGroups();
  });
</script>

<AdminHead title="그룹 관리" subtitle="그룹과 멤버 관리">
<section class="groups-section" aria-label="그룹 관리">
  <div class="groups-head">
    <Users size={14} strokeWidth={2.2}/>
    <span class="groups-title">그룹 관리</span>
    <span class="groups-count">{groups.length}개</span>
  </div>

  <div class="groups-add">
    <input
      type="text"
      bind:value={newGroupName}
      placeholder="새 그룹 이름"
      aria-label="새 그룹 이름"
      onkeydown={(e) => { if (e.key === 'Enter') void addGroup(); }}
    />
    <button class="groups-add-btn" type="button" disabled={groupBusy || !newGroupName.trim()} onclick={addGroup}>
      <Plus size={13} strokeWidth={2.6}/>
      추가
    </button>
  </div>

  {#if groupsError}
    <StateMessage kind="error" text={groupsError} />
  {/if}

  {#if groupsLoading && groups.length === 0}
    <StateMessage text="불러오는 중…" />
  {:else if groups.length === 0}
    <StateMessage text="등록된 그룹이 없어요." />
  {:else}
    <div class="groups-list">
      {#each groups as group (group.id)}
        <div class="group-card">
          {#if editingGroupId === group.id}
            <div class="group-card-head">
              <input
                class="group-edit-input"
                type="text"
                bind:value={editingGroupName}
                aria-label="그룹 이름"
                onkeydown={(e) => { if (e.key === 'Enter') void saveGroupName(group.id); if (e.key === 'Escape') editingGroupId = null; }}
              />
              <button class="icon-btn-sm" type="button" onclick={() => saveGroupName(group.id)} aria-label="저장" title="저장"><Check size={13} strokeWidth={2.4}/></button>
              <button class="icon-btn-sm" type="button" onclick={() => editingGroupId = null} aria-label="취소" title="취소"><X size={13} strokeWidth={2.4}/></button>
            </div>
          {:else}
            <div class="group-card-head">
              <button class="group-card-toggle" type="button" onclick={() => toggleGroup(group.id)} aria-expanded={!!expanded[group.id]} aria-label="{group.name} {expanded[group.id] ? '접기' : '펼치기'}">
                <span class="group-name">{group.name}</span>
                <span class="group-count">{group.memberCount}명</span>
              </button>
              <button class="icon-btn-sm" type="button" onclick={() => { editingGroupId = group.id; editingGroupName = group.name; }} aria-label="이름 수정" title="이름 수정"><Pencil size={12} strokeWidth={2.2}/></button>
              <button class="icon-btn-sm" type="button" onclick={() => deleteGroup(group.id)} aria-label="그룹 삭제" title="그룹 삭제"><Trash2 size={12} strokeWidth={2.2}/></button>
              <button class="group-card-toggle-chev" type="button" onclick={() => toggleGroup(group.id)} data-open={!!expanded[group.id]} aria-label="{group.name} {expanded[group.id] ? '접기' : '펼치기'}" aria-expanded={!!expanded[group.id]}>
                <ChevronDown size={16} strokeWidth={2.2}/>
              </button>
            </div>
          {/if}

          {#if expanded[group.id]}
            <div class="group-members">
              {#if membersLoading[group.id]}
                <span class="groups-empty">멤버 불러오는 중…</span>
              {:else if groupMembers(group.id).length === 0}
                <span class="group-members-empty">멤버 없음</span>
              {:else}
                {#each groupMembers(group.id) as m (m.userId)}
                  <div class="group-member">
                    <Avatar size="sm" name={m.name} avatar={m.avatar} />
                    <div class="member-body">
                      <span class="member-name-chip"><span class="member-name">{m.name}</span><PrimaryGroupBadge groupName={m.primaryGroup} /></span>
                      <span class="member-id">@{m.username}</span>
                    </div>
                    <select
                      class="member-role"
                      aria-label={`${m.name} 역할`}
                      value={m.role}
                      onchange={(e) => changeRole(m.userId, (e.currentTarget as HTMLSelectElement).value)}
                    >
                      <option value="사용자">사용자</option>
                      <option value="관리자">관리자</option>
                    </select>
                    <button class="icon-btn-sm" type="button" onclick={() => removeMember(group.id, m.userId)} aria-label="{m.name} 삭제" title="멤버 삭제"><X size={12} strokeWidth={2.4}/></button>
                  </div>
                {/each}
              {/if}
              <button class="group-add-member" type="button" onclick={() => togglePicker(group.id)} aria-expanded={pickerGroupId === group.id}>
                <Plus size={12} strokeWidth={2.6}/>
                멤버 추가
                <ChevronDown size={12} strokeWidth={2.2}/>
              </button>
              {#if pickerGroupId === group.id}
                <div class="member-picker">
                  {#if usersLoading}
                    <span class="member-picker-empty">유저 불러오는 중…</span>
                  {:else}
                  <div class="member-picker-search">
                    <Search size={12} strokeWidth={2.4} aria-hidden="true"/>
                    <input
                      type="text"
                      class="member-picker-input"
                      placeholder="멤버 검색"
                      bind:value={pickerQuery}
                      aria-label="멤버 검색"
                    />
                  </div>
                  {#each shownUsers(group.id) as u (u.id)}
                    <button class="member-picker-item" type="button" onclick={() => addMember(group.id, u.id)}>
                      <Avatar size="xs" name={u.name} avatar={u.avatar} />
                      <span class="member-name-chip"><span class="member-name">{u.name}</span><PrimaryGroupBadge groupName={u.primaryGroup} /></span>
                      <span class="member-id">@{u.username}</span>
                    </button>
                  {/each}
                  {#if filteredUsers(group.id).length === 0}
                    <span class="member-picker-empty">검색 결과가 없어요</span>
                  {:else if !pickerExpanded && !pickerQuery.trim() && availableUsers(group.id).length > 3}
                    <button class="member-picker-more" type="button" onclick={() => pickerExpanded = true}>전체 {filteredUsers(group.id).length}명 보기</button>
                  {/if}
                  {/if}
                </div>
              {/if}
            </div>
          {/if}
        </div>
      {/each}
    </div>
  {/if}
</section>
</AdminHead>
