import { useState } from "react";
import { View } from "react-native";
import { isMemberInProjectSeason } from "../../data/taskPeople";
import { Text } from "../../i18n";
import type { Meeting } from "../../types/domain";
import { ActionButton } from "../../ui/ActionButton";
import { localTodayDate } from "../../ui/helpers";
import { DropdownField, EditorModal, ModalField, ToggleField } from "../../ui/ui";
import type { AppScreenProps } from "../types";

type Selection = Record<string, { previousHours: number | null; hours?: string }>;
type Props = Pick<AppScreenProps, "meetings" | "attendanceRecords" | "seasons" | "members" | "canMentorApprove" | "mutate" | "appResponsiveStyles" | "syncError">;

function localDay(instant: Date) {
  return new Date(instant.getTime() - instant.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}

function meetingDay(meeting: Meeting) {
  const start = new Date(meeting.startAt || meeting.date + "T12:00:00");
  if (!Number.isFinite(start.getTime())) return null;
  const date = localDay(start);
  if (meeting.date && meeting.date !== date) return null;
  const end = new Date(meeting.endAt ?? "");
  const duration = (end.getTime() - start.getTime()) / 3600000;
  const hours = meeting.startAt && duration > 0 && duration <= 24 && localDay(end) === date
    ? String(Math.round(duration * 100) / 100) : "";
  return { id: meeting.id, name: date + " · " + meeting.title, date, hours,
    seasonId: meeting.seasonId, startOffsetMinutes: -start.getTimezoneOffset() };
}

export function AttendanceScreen(props: Props) {
  const [meetingId, select] = useState("");
  if (!props.canMentorApprove) return null;
  const today = localTodayDate();
  const options = props.meetings.flatMap(meeting => {
    const day = meetingDay(meeting);
    const season = props.seasons.find(row => row.id === meeting.seasonId);
    return day && season && season.startDate <= day.date && day.date <= season.endDate && day.date <= today ? [day] : [];
  }).sort((a, b) => b.date.localeCompare(a.date));
  const day = options.find(row => row.id === meetingId);
  if (!options.length) return null;
  return <>
    <ActionButton variant="quick" responsiveStyles={props.appResponsiveStyles} onPress={() => select(options[0].id)}>
      Record attendance
    </ActionButton>
    {day && <RollCall key={day.id + day.date} {...props} day={day} close={() => select("")}
      picker={<DropdownField label="Meeting" value={day.id} options={options} onChange={select} />} />}
  </>;
}

type Day = NonNullable<ReturnType<typeof meetingDay>>;
function RollCall({ day, close, picker, attendanceRecords, members, mutate, syncError, appResponsiveStyles }: Props & {
  day: Day; close: () => void; picker: React.ReactNode;
}) {
  const [defaultHours, setDefaultHours] = useState(day.hours);
  const [selected, setSelected] = useState<Selection>({});
  const [failed, setFailed] = useState(false);
  const totals = new Map<string, number | undefined>();
  for (const record of attendanceRecords) {
    if (record.date === day.date) totals.set(record.memberId, totals.has(record.memberId) ? undefined : record.totalHours);
  }
  const roster = members.filter(member => isMemberInProjectSeason(member, day.seasonId))
    .sort((a, b) => a.name.localeCompare(b.name));
  const entries = Object.entries(selected).map(([memberId, { previousHours, hours = defaultHours }]) => ({
    memberId, previousHours, totalHours: hours.trim() ? Number(hours.replace(",", ".")) : NaN,
  }));
  const changes = entries.filter(entry => entry.totalHours !== entry.previousHours);
  const unavailable = entries.filter(row => !roster.some(member => member.id === row.memberId));
  const changed = unavailable.length > 0 || entries.some(row =>
    (totals.has(row.memberId) ? totals.get(row.memberId) : null) !== row.previousHours);
  const invalid = entries.some(({ totalHours, previousHours }) => !Number.isFinite(totalHours) ||
    totalHours > 24 || totalHours < 0 || (totalHours === 0 && previousHours === null));
  const save = async () => {
    if (changed || invalid) return;
    if (!changes.length) return close();
    const ok = await mutate("/api/meetings/" + encodeURIComponent(day.id) + "/attendance", {
      method: "POST", body: JSON.stringify({ date: day.date, startOffsetMinutes: day.startOffsetMinutes,
        currentOffsetMinutes: -new Date().getTimezoneOffset(), entries: changes }),
    });
    if (ok) close();
    else setFailed(true);
  };
  return <EditorModal visible title="Attendance" onCancel={close} onSave={save}
    saveLabel={changes.length ? "Save daily totals (" + changes.length + ")" : "Done"}>
    {entries.length ? <Text>{day.name}</Text> : picker}
    <Text>Select attendees and review total hours across all meetings that day.</Text>
    {roster.some(member => !totals.has(member.id)) && <ModalField label="Default hours for new entries"
      keyboardType="decimal-pad" placeholder="Hours" value={defaultHours} onChangeText={setDefaultHours} />}
    {unavailable.length > 0 ? <ActionButton variant="quick" responsiveStyles={appResponsiveStyles} onPress={() => {
      const next = { ...selected };
      for (const { memberId } of unavailable) delete next[memberId];
      setSelected(next);
      setFailed(false);
    }}>Remove unavailable attendees ({unavailable.length})</ActionButton> : changed ? <Text>Attendance changed. Deselect changed rows and review their latest hours.</Text>
      : invalid ? <Text>Enter up to 24 hours. New attendees need a positive total.</Text>
      : failed ? <Text>{syncError || "Attendance could not be confirmed. Check the day before retrying."}</Text> : null}
    {!roster.length && <Text>No active members for this season.</Text>}
    {roster.map(({ id, name }) => {
      const hours = totals.get(id);
      const row = selected[id];
      const duplicate = totals.has(id) && hours === undefined;
      if (duplicate && !row) return <Text key={id}>{name} · Multiple totals, skipped</Text>;
      return <View key={id}>
        <ToggleField role="checkbox" label={name + (hours === undefined ? "" : " · " + hours + " h recorded")}
          value={!!row} onToggle={checked => {
            const next = { ...selected };
            if (checked) next[id] = { previousHours: hours ?? null, hours: hours?.toString() };
            else delete next[id];
            setSelected(next);
            setFailed(false);
          }} />
        {row && (duplicate || row.previousHours !== (hours ?? null)) ? <Text>{name} · Deselect to review the new total.</Text>
          : row && <ModalField label={"Daily hours for " + name} placeholder="Hours" value={row.hours ?? defaultHours} keyboardType="decimal-pad"
          onChangeText={value => setSelected({ ...selected, [id]: { ...row, hours: value } })} />}
      </View>;
    })}
  </EditorModal>;
}
