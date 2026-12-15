export type TeamTask = {
  id: string; title: string; scope: 'branch' | 'user'; branchId: string | null;
  weekdays: number[]; assigneeIds: string[] | null; isActive: boolean;
};
export type TeamCheck = { userId: string; userName: string; time: string };
export type TeamMember = { id: string; name: string; isTechnician: boolean };
export type TeamAttendance = { userId: string; userName: string; status: string; checkIn: string | null; checkOut: string | null };
export type TeamBranch = {
  id: string; name: string; members: TeamMember[]; attendance: TeamAttendance[];
  tasks: Array<TeamTask & { checks: TeamCheck[] }>;
  /** Null = lokasi cabang belum diatur, absen tidak diperiksa GPS. */
  radius: number | null;
};
export type TeamBoardData = { date: string; userId: string; canManage: boolean; branches: TeamBranch[]; allTasks: TeamTask[] };

export const isTechnicianRole = (code?: string, name?: string) =>
  code?.trim().toUpperCase() === 'TKN' || /teknisi|technician/i.test(name || '');

/** Orang yang harus mengerjakan tugas perorangan di satu cabang. */
export const taskAssignees = (task: TeamTask, members: TeamMember[]) =>
  members.filter(member => task.assigneeIds ? task.assigneeIds.includes(member.id) : member.isTechnician);

export const readPosition = () => new Promise<{ latitude: number; longitude: number; accuracy: number }>((resolve, reject) => {
  if (!navigator.geolocation) { reject(new Error('HP atau browser ini tidak mendukung lokasi.')); return; }
  navigator.geolocation.getCurrentPosition(
    ({ coords }) => resolve({ latitude: coords.latitude, longitude: coords.longitude, accuracy: coords.accuracy }),
    error => reject(new Error(error.code === error.PERMISSION_DENIED
      ? 'Akses lokasi ditolak. Izinkan lokasi untuk situs ini di pengaturan browser.'
      : 'Lokasi belum terbaca. Aktifkan GPS lalu coba lagi.')),
    { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 },
  );
});
