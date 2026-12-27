export type Role = 'admin' | 'member';

export interface Profile { id: string; display_name: string }
export interface Circle { id: string; parent_name: string; split_mode: 'equal' | 'custom'; created_by: string }
export interface Member {
  circle_id: string; user_id: string; role: Role; share_pct: number | null;
  joined_at: string; left_at: string | null;
  name: string; color: string; initial: string;
}
export interface Invite { id: string; circle_id: string; token: string; expires_at: string; revoked: boolean; created_at: string }
export interface Visit {
  id: string; circle_id: string; user_id: string; visit_date: string;
  start_time: string | null; end_time: string | null;
  kind: 'visit' | 'shift' | 'take'; status: 'planned' | 'done'; note: string | null; created_by: string;
  person_id: string | null;   // ריק = ההורה של המעגל
}
export interface CarePerson { id: string; circle_id: string; name: string; created_by: string; created_at: string }
export interface Medication {
  id: string; circle_id: string; name: string; dosage: string; times: string[];
  instructions: string; active: boolean; created_at: string; updated_at: string;
}
export interface MedHistory {
  id: number; medication_id: string; action: 'created' | 'updated' | 'stopped' | 'resumed';
  changed_by: string | null; changed_at: string; reason: string | null;
  old_data: Record<string, unknown> | null; new_data: Record<string, unknown> | null;
}
export interface DoctorVisit {
  id: string; circle_id: string; visit_date: string; visit_time: string | null; person_id?: string | null; doctor_name: string; specialty: string;
  summary: string; follow_up: string; attachments: string[]; created_by: string;
}
export interface Expense {
  id: string; circle_id: string; paid_by: string; amount: number; description: string;
  expense_date: string; shares: Record<string, number>; created_by: string;
}
export interface Settlement { id: string; circle_id: string; from_user: string; to_user: string; amount: number; settled_on: string; created_by: string }
export interface Task {
  id: string; circle_id: string; title: string; notes: string; assignee: string | null;
  due_date: string | null; done_at: string | null; done_by: string | null; created_by: string; created_at: string;
}
export interface Activity { id: number; circle_id: string; actor: string | null; kind: string; data: Record<string, unknown>; created_at: string }
