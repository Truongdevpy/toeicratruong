// @vitest-environment jsdom
import React from 'react';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { AdminOnboardingSurveysPanel } from './AdminOnboardingSurveysPanel';
import { api } from '../services/api';

vi.mock('../services/api', () => ({
  api: {
    getAdminOnboardingSurveys: vi.fn(),
    deleteAdminOnboardingSurvey: vi.fn(),
  },
}));

const sampleResponse = {
  items: [
    {
      id: 11,
      user_id: 22,
      user_name: 'Trần Minh Anh',
      user_email: 'minhanh@example.com',
      is_vip: true,
      source: 'TikTok',
      purpose: 'Đủ điều kiện tốt nghiệp',
      target_score: 750,
      current_level: '300–500',
      exam_timeline: '3-6 tháng',
      daily_minutes: 45,
      weakest_skills: ['Listening (Part 1-4)'],
      is_completed: true,
      school_name: 'Đại học Bách Khoa Hà Nội',
      created_at: '2026-11-27T09:00:00Z',
      created_at_vn: '27/11/2026 16:00',
    },
  ],
  total: 1,
  page: 1,
  size: 12,
  stats: {
    total_surveys: 12,
    unique_users: 10,
    total_students: 25,
    skipped_or_no_survey: 3,
    avg_target_score: 720,
    avg_daily_minutes: 45,
    top_source: 'TikTok',
    by_source: [
      { label: 'TikTok', count: 7 },
      { label: 'Facebook', count: 5 },
    ],
    by_purpose: [
      { label: 'Đủ điều kiện tốt nghiệp', count: 8 },
      { label: 'Xin việc làm & Doanh nghiệp', count: 4 },
    ],
    by_target_score: [
      { label: '650+', score: 650, count: 4 },
      { label: '750+', score: 750, count: 8 },
    ],
    by_exam_timeline: [{ label: '3-6 tháng', count: 12 }],
  },
  filters: {
    sources: ['TikTok', 'Facebook'],
    purposes: ['Đủ điều kiện tốt nghiệp', 'Xin việc làm & Doanh nghiệp'],
  },
};

describe('AdminOnboardingSurveysPanel component', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    cleanup();
  });

  it('loads and renders onboarding survey stats, breakdown, and rows', async () => {
    vi.mocked(api.getAdminOnboardingSurveys).mockResolvedValueOnce(sampleResponse);

    render(<AdminOnboardingSurveysPanel />);

    expect(await screen.findByText('Khảo sát đầu vào học viên')).toBeTruthy();
    expect((await screen.findAllByText('Trần Minh Anh')).length).toBeGreaterThan(0);
    expect(screen.getAllByText('TikTok').length).toBeGreaterThan(0);
    expect(screen.getAllByText('750+').length).toBeGreaterThan(0);
    expect(screen.getByText('12 lượt khảo sát')).toBeTruthy();
  });

  it('filters by source and deletes a survey record', async () => {
    vi.mocked(api.getAdminOnboardingSurveys).mockResolvedValue(sampleResponse);
    vi.mocked(api.deleteAdminOnboardingSurvey).mockResolvedValueOnce({
      status: 'success',
      message: 'Deleted',
    });
    const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(true);

    render(<AdminOnboardingSurveysPanel />);

    await screen.findAllByText('Trần Minh Anh');

    const sourceSelect = screen.getByLabelText('Lọc theo nguồn') as HTMLSelectElement;
    fireEvent.change(sourceSelect, { target: { value: 'Facebook' } });

    await waitFor(() => {
      expect(api.getAdminOnboardingSurveys).toHaveBeenLastCalledWith(
        expect.objectContaining({ source: 'Facebook', page: 1 })
      );
    });

    const deleteButtons = screen.getAllByLabelText('Xóa khảo sát #11');
    fireEvent.click(deleteButtons[0]);

    await waitFor(() => {
      expect(api.deleteAdminOnboardingSurvey).toHaveBeenCalledWith(11);
    });

    confirmSpy.mockRestore();
  });
});
