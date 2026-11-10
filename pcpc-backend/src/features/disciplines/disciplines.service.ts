import { listActiveDisciplines } from './disciplines.repository.js';

/** Reference data: the engineering disciplines records can be tagged with. */
export function listDisciplines() {
  return listActiveDisciplines();
}
