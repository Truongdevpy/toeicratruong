import { describe, it, expect } from 'vitest';
import { splitMultiPassage, inferDocumentMeta } from './passageSplitter';

describe('passageSplitter', () => {
  it('splits Harbor Lights Design Expo passage into 2 documents', () => {
    const passage = `Harbor Lights Design Expo

Exhibit Schedule

Thursday, March 14
- 2:00 P.M. Opening presentation by Lena Ortiz
- 7:00 P.M. Interactive display session by Northbay Studio (to be held in the Meridian Gallery)

Friday, March 15
- 5:30 P.M. Product demonstration by Argo Home Systems
- 7:15 P.M. Closing talk by Marcus Bell

All exhibits are located in the Seaview Convention Center unless otherwise indicated. Visitors may leave personal bags at the reception desk.

From Harbor Lights Design Expo, March 14, 10:05 A.M.

Due to repairs in the main exhibition area, this afternoon's presentation will be moved to Room C of the Seaview Convention Center. Large equipment cannot be brought inside, but visitors may use the storage lockers near the entrance.

This evening's interactive display session has been delayed until 1:00 P.M. tomorrow; the student design team will present their display during the original evening time slot instead.

We expect all Friday activities to proceed at the main exhibition area.`;

    const docs = splitMultiPassage(passage);
    expect(docs).toHaveLength(2);
    expect(docs[0]).toContain('Exhibit Schedule');
    expect(docs[0]).toContain('Harbor Lights Design Expo');
    expect(docs[1]).toContain('From Harbor Lights Design Expo, March 14, 10:05 A.M.');

    const meta1 = inferDocumentMeta(docs[0], 1);
    expect(meta1.type).toBe('schedule');
    expect(meta1.title).toContain('Lịch trình');

    const meta2 = inferDocumentMeta(docs[1], 2);
    expect(meta2.type).toBe('notice');
    expect(meta2.badge).toBe('Thông báo');
  });

  it('splits passages separated by dashed lines', () => {
    const passage = `Announcement of New Hours\n\nThe office will open at 8 AM.\n\n-------\n\nTo: Staff\nFrom: Manager\nSubject: Shifts\n\nPlease check your schedule.`;
    const docs = splitMultiPassage(passage);
    expect(docs).toHaveLength(2);
    expect(docs[0]).toContain('Announcement of New Hours');
    expect(docs[1]).toContain('To: Staff');

    const meta1 = inferDocumentMeta(docs[0], 1);
    expect(meta1.type).toBe('notice');

    const meta2 = inferDocumentMeta(docs[1], 2);
    expect(meta2.type).toBe('email');
    expect(meta2.badge).toBe('E-mail');
  });

  it('splits HTML sibling blocks', () => {
    const passage = `<div><p>Document 1 content</p></div><div><p>Document 2 content</p></div>`;
    const docs = splitMultiPassage(passage);
    expect(docs).toHaveLength(2);
    expect(docs[0]).toContain('Document 1');
    expect(docs[1]).toContain('Document 2');
  });

  it('keeps single passages intact', () => {
    const passage = `Notice to all residents of Maple Street. Road repairs will occur on Friday.`;
    const docs = splitMultiPassage(passage);
    expect(docs).toHaveLength(1);
    expect(docs[0]).toBe(passage);
  });
});
