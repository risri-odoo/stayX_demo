import { describe, expect, it } from 'vitest';
import { haipPriorityFor, haipRequestBody, haipTypeFor, referenceTag, ticketChangeFor } from './HaipServiceRequestSync.js';

const base = {
  requestReference: 'SR-12345',
  title: 'Extra towels · ASAP',
  description: null,
  guestNotes: 'Two bath towels please',
  guestName: 'David P.',
  priority: 'NORMAL',
  preferredTimeLabel: 'As Soon As Possible',
  permissionToEnter: true,
  roomNumber: '101',
};
const ids = { propertyId: 'a0000001-0000-4000-a000-000000000001', roomId: 'room-uuid', reservationId: 'res-uuid' };

describe('guest requests -> HAIP service requests', () => {
  it('maps housekeeping to service_request, maintenance and emergencies to maintenance', () => {
    expect(haipTypeFor('SERVICE_REQUEST')).toBe('service_request');
    expect(haipTypeFor('MAINTENANCE_REQUEST')).toBe('maintenance');
    expect(haipTypeFor('EMERGENCY_INCIDENT')).toBe('maintenance');
  });

  it('gives emergencies priority 10 and HIGH maintenance 5 (HAIP shows 5+ as High)', () => {
    expect(haipPriorityFor('EMERGENCY_INCIDENT', 'CRITICAL')).toBe(10);
    expect(haipPriorityFor('MAINTENANCE_REQUEST', 'HIGH')).toBe(5);
    expect(haipPriorityFor('MAINTENANCE_REQUEST', 'NORMAL')).toBe(1);
    expect(haipPriorityFor('SERVICE_REQUEST', 'LOW')).toBe(0);
  });

  it('builds the HAIP body with the room, stay, guest and the StayX reference', () => {
    const body = haipRequestBody({ ...base, recordType: 'SERVICE_REQUEST' }, ids);
    expect(body).toMatchObject({
      propertyId: ids.propertyId,
      roomId: 'room-uuid',
      reservationId: 'res-uuid',
      type: 'service_request',
      priority: 1,
      title: 'Room 101: Extra towels · ASAP',
    });
    expect(body.description).toContain('Guest note: Two bath towels please');
    expect(body.description).toContain('Permission to enter: yes');
    expect(body.description).toContain('Guest: David P. (room 101)');
    expect(body.description).toContain(referenceTag('SR-12345'));
  });

  it('marks emergencies in the title and leaves out unknown ids', () => {
    const body = haipRequestBody(
      { ...base, recordType: 'EMERGENCY_INCIDENT', title: 'Medical emergency', priority: 'CRITICAL', preferredTimeLabel: null },
      { ...ids, roomId: null },
    );
    expect(body.title).toBe('EMERGENCY - Room 101: Medical emergency');
    expect(body.priority).toBe(10);
    expect(body).not.toHaveProperty('roomId');
    expect(body.description).not.toContain('Permission to enter');
  });

  it('moves the guest ticket forward only', () => {
    expect(ticketChangeFor('open', { status: 'PENDING', cancelled: false })).toBeNull();
    expect(ticketChangeFor('in_progress', { status: 'PENDING', cancelled: false })).toEqual({ status: 'IN_PROGRESS' });
    expect(ticketChangeFor('in_progress', { status: 'IN_PROGRESS', cancelled: false })).toBeNull();
    expect(ticketChangeFor('done', { status: 'IN_PROGRESS', cancelled: false })).toEqual({ status: 'COMPLETED' });
    expect(ticketChangeFor('in_progress', { status: 'COMPLETED', cancelled: false })).toBeNull();
    expect(ticketChangeFor('cancelled', { status: 'PENDING', cancelled: false })).toEqual({ cancel: true });
    expect(ticketChangeFor('done', { status: 'PENDING', cancelled: true })).toBeNull();
  });

  it('follows the linked housekeeping task when there is one (HAIP staff work the task)', () => {
    const pending = { status: 'PENDING', cancelled: false };
    // create-task sets the request in_progress at once; the task says nobody started yet
    expect(ticketChangeFor('in_progress', pending, 'pending')).toEqual({ status: 'STAFF_ASSIGNED' });
    expect(ticketChangeFor('in_progress', pending, 'assigned')).toEqual({ status: 'STAFF_ASSIGNED' });
    expect(ticketChangeFor('in_progress', { status: 'STAFF_ASSIGNED', cancelled: false }, 'in_progress')).toEqual({ status: 'IN_PROGRESS' });
    expect(ticketChangeFor('in_progress', { status: 'IN_PROGRESS', cancelled: false }, 'completed')).toEqual({ status: 'COMPLETED' });
    expect(ticketChangeFor('in_progress', { status: 'IN_PROGRESS', cancelled: false }, 'inspected')).toEqual({ status: 'COMPLETED' });
    expect(ticketChangeFor('in_progress', { status: 'IN_PROGRESS', cancelled: false }, 'skipped')).toBeNull();
    // the request closed in HAIP wins, whatever the task says
    expect(ticketChangeFor('done', { status: 'STAFF_ASSIGNED', cancelled: false }, 'assigned')).toEqual({ status: 'COMPLETED' });
    expect(ticketChangeFor('cancelled', { status: 'STAFF_ASSIGNED', cancelled: false }, 'assigned')).toEqual({ cancel: true });
  });
});
