import test from 'node:test';
import assert from 'node:assert/strict';
import { buildRequirementRooms, normalizeRoomCount } from '../src/config/propertyTypeConfig.js';

test('residential bedroom and bathroom counts control generated room rows', () => {
  const rooms = buildRequirementRooms('Apartment', 2, 2);

  assert.equal(rooms.filter((room) => room.generatedRoomKind === 'bedroom').length, 2);
  assert.equal(rooms.filter((room) => room.generatedRoomKind === 'bathroom').length, 2);
  assert.deepEqual(
    rooms.filter((room) => room.generatedRoomKind).map((room) => room.name),
    ['Master Bedroom', 'Bedroom 2', 'Master Bathroom', 'Common Bathroom']
  );
});

test('changing room counts preserves dimensions and custom rooms while removing excess bedrooms', () => {
  const initialRooms = buildRequirementRooms('Apartment', 3, 2);
  const changedRooms = buildRequirementRooms('Apartment', 2, 1, [
    ...initialRooms.map((room) => room.name === 'Bedroom 2' ? { ...room, lengthFt: 15 } : room),
    { name: 'Prayer Room', roomType: 'Custom', lengthFt: 8, widthFt: 7, custom: true, optional: true }
  ]);

  assert.equal(changedRooms.find((room) => room.name === 'Bedroom 2').lengthFt, 15);
  assert.equal(changedRooms.some((room) => room.name === 'Bedroom 3'), false);
  assert.equal(changedRooms.some((room) => room.name === 'Prayer Room'), true);
  assert.equal(changedRooms.filter((room) => room.generatedRoomKind === 'bathroom').length, 1);
});

test('room counts are whole numbers capped at twenty', () => {
  assert.equal(normalizeRoomCount(2.9), 2);
  assert.equal(normalizeRoomCount(-1), 0);
  assert.equal(normalizeRoomCount(25), 20);
});
