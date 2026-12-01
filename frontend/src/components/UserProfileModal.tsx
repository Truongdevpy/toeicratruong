import React, { useEffect, useState } from 'react';
import {
  Crown,
  X,
  Flame,
  MessageSquare,
  Heart,
  CheckCircle2,
  AlertCircle,
  UserPlus,
  UserCheck,
  UserMinus,
  Clock
} from 'lucide-react';
import { api } from '../services/api';
import { cleanDisplayName } from '../utils/displayName';
import { chatService } from '../services/chatService';
import { useAuth } from '../context/AuthContext';

interface UserProfileModalProps {
  isOpen: boolean;
  onClose: () => void;
  userId: number | null;
  isLeaderboardProfile?: boolean;
  onOpenChat?: (userId: number) => void;
  onOpenRBAC?: () => void;
  onNavigate?: (path: string) => void;
}

export const UserProfileModal: React.FC<UserProfileModalProps> = ({
  isOpen,
  onClose,
  userId,
  isLeaderboardProfile,
  onOpenChat,
  onOpenRBAC,
}) => {
  const { user: currentUser } = useAuth();
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [profile, setProfile] = useState<any | null>(null);
  const [cheered, setCheered] = useState(false);

  // Friendship states
  const [friendshipStatus, setFriendshipStatus] = useState<'none' | 'pending_sent' | 'pending_received' | 'friends'>('none');
  const [requestId, setRequestId] = useState<number | undefined>(undefined);
  const [friendActionLoading, setFriendActionLoading] = useState(false);
  const [friendSuccessMsg, setFriendSuccessMsg] = useState<string | null>(null);

  const loadProfile = async (id: number) => {
    try {
      setLoading(true);
      setLoadError(null);
      const res = await api.getPublicProfile(id, !isLeaderboardProfile);
      setProfile(res);
    } catch {
      setProfile(null);
      setLoadError('Không thể tải hồ sơ học viên vào lúc này. Vui lòng thử lại sau.');
    } finally {
      setLoading(false);
    }
  };

  const checkFriendship = async (id: number) => {
    try {
      const res = await chatService.getFriendshipStatus(id);
      setFriendshipStatus(res.status);
      setRequestId(res.request_id);
    } catch {
      setFriendshipStatus('none');
    }
  };

  useEffect(() => {
    if (isOpen && userId) {
      loadProfile(userId);
    } else {
      setProfile(null);
      setCheered(false);
      setFriendshipStatus('none');
      setRequestId(undefined);
      setFriendSuccessMsg(null);
    }
  }, [isOpen, userId]);

  useEffect(() => {
    const realUid = profile?.user_id;
    if (isOpen && realUid && currentUser && realUid !== currentUser.id) {
      checkFriendship(realUid);
    } else {
      setFriendshipStatus('none');
      setRequestId(undefined);
    }
  }, [isOpen, profile?.user_id, currentUser]);



  const handleSendFriendRequest = async () => {
    const targetId = profile?.user_id || (!isLeaderboardProfile ? (profile?.id || userId) : null);
    if (!targetId || friendActionLoading) {
      if (!profile?.user_id && isLeaderboardProfile) {
        alert('Tài khoản này là tài khoản thi đua mẫu, chưa liên kết với người dùng thực để kết bạn.');
      }
      return;
    }
    try {
      setFriendActionLoading(true);
      const res = await chatService.sendFriendRequest(targetId);
      setFriendSuccessMsg(res.message);
      if (res.message && res.message.includes('thành công')) {
        setFriendshipStatus('friends');
      } else {
        setFriendshipStatus('pending_sent');
      }
    } catch (err: any) {
      alert(err.message || 'Không thể gửi lời mời kết bạn');
    } finally {
      setFriendActionLoading(false);
    }
  };

  const handleAcceptFriendRequest = async () => {
    if (!requestId || friendActionLoading) return;
    try {
      setFriendActionLoading(true);
      await chatService.respondFriendRequest(requestId, 'accept');
      setFriendshipStatus('friends');
      setFriendSuccessMsg('Đã chấp nhận kết bạn thành công!');
    } catch {
      alert('Không thể chấp nhận kết bạn');
    } finally {
      setFriendActionLoading(false);
    }
  };

  const handleDeclineFriendRequest = async () => {
    if (!requestId || friendActionLoading) return;
    try {
      setFriendActionLoading(true);
      await chatService.respondFriendRequest(requestId, 'reject');
      setFriendshipStatus('none');
      setFriendSuccessMsg('Đã từ chối lời mời kết bạn');
    } catch {
      alert('Không thể từ chối kết bạn');
    } finally {
      setFriendActionLoading(false);
    }
  };

  const handleRemoveFriend = async () => {
    const targetId = profile?.user_id || (!isLeaderboardProfile ? (profile?.id || userId) : null);
    if (!targetId || friendActionLoading) return;
    if (!window.confirm('Bạn có chắc muốn hủy kết bạn với người này không?')) return;
    try {
      setFriendActionLoading(true);
      await chatService.removeFriend(targetId);
      setFriendshipStatus('none');
      setFriendSuccessMsg('Đã hủy kết bạn thành công');
    } catch {
      alert('Không thể hủy kết bạn');
    } finally {
      setFriendActionLoading(false);
    }
  };

  const handleCheer = async () => {
    if (!profile || cheered) return;
    try {
      setCheered(true);
      setProfile((prev: any) => prev ? { ...prev, cheer_count: (prev.cheer_count || 0) + 1 } : prev);
      await api.cheerLeaderboardUser(profile.id);
    } catch (err: any) {
      setCheered(false);
      setProfile((prev: any) => prev ? { ...prev, cheer_count: Math.max(0, (prev.cheer_count || 1) - 1) } : prev);
      alert(err?.message || 'Không thể thả tim lúc này. Vui lòng thử lại.');
    }
  };

  if (!isOpen) return null;

  const targetUserId = profile?.user_id || (!isLeaderboardProfile ? (profile?.id || userId) : null);
  const isSelf = Boolean(
    currentUser &&
    ((profile?.user_id && currentUser.id === profile.user_id) ||
     (!profile?.user_id && !isLeaderboardProfile && (userId === currentUser.id || profile?.id === currentUser.id)))
  );

  return (
    <div className="fixed inset-0 z-[9000] flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-xs">
      <div className="bg-white rounded-xl w-full max-w-md shadow-2xl border border-slate-200 overflow-hidden space-y-4 animate-in fade-in zoom-in-95 duration-150">
        {/* Header Cover */}
        <div className="relative h-24 bg-gradient-to-r from-blue-600 via-indigo-600 to-purple-600 p-4 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="w-10 h-10 min-h-[44px] min-w-[44px] rounded-lg bg-white/20 hover:bg-white/30 text-white flex items-center justify-center transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Profile Card Body */}
        <div className="px-6 pb-6 pt-0 relative -mt-12 space-y-4">
          {friendSuccessMsg && (
            <div className="p-2.5 bg-emerald-50 border border-emerald-200 rounded-xl text-xs text-emerald-800 flex items-center justify-between shadow-xs">
              <span className="font-medium">{friendSuccessMsg}</span>
              <button
                type="button"
                onClick={() => setFriendSuccessMsg(null)}
                className="text-emerald-500 hover:text-emerald-700 p-1 cursor-pointer font-bold"
                aria-label="Đóng thông báo"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {loading ? (
            <div className="py-12 text-center text-xs text-slate-500">Đang tải hồ sơ học viên...</div>
          ) : loadError || !profile ? (
            <div className="py-10 text-center space-y-2" role="alert">
              <p className="text-xs font-semibold text-rose-600">{loadError || 'Không tìm thấy hồ sơ học viên.'}</p>
            </div>
          ) : (
            <>
              {/* Avatar & Basic Info */}
              <div className="flex items-end justify-between">
                <div className="relative">
                  {profile.avatar_url ? (
                    <img
                      src={profile.avatar_url}
                      alt={profile.full_name}
                      className="w-20 h-20 rounded-xl object-cover ring-4 ring-white shadow-md bg-white"
                    />
                  ) : (
                    <div className="w-20 h-20 rounded-xl ring-4 ring-white shadow-md bg-gradient-to-br from-blue-600 to-indigo-600 text-white font-black text-2xl flex items-center justify-center">
                      {(profile.full_name || 'U').charAt(0).toUpperCase()}
                    </div>
                  )}
                  <span className="absolute -bottom-1 -right-1 px-2 py-0.5 rounded-md bg-[#1E3A8A] text-white font-black text-[10px] border-2 border-white shadow-xs">
                    #{profile.rank || 15}
                  </span>
                </div>

                <div className="flex items-center gap-1.5 flex-wrap justify-end">
                  <button
                    type="button"
                    onClick={handleCheer}
                    disabled={cheered}
                    className={`px-2.5 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1 shadow-2xs transition-all cursor-pointer ${
                      cheered
                        ? 'bg-rose-50 text-rose-600 border border-rose-200'
                        : 'bg-white hover:bg-rose-50 text-slate-700 hover:text-rose-600 border border-slate-200'
                    }`}
                    title="Cổ vũ học viên"
                  >
                    <Heart className={`w-3.5 h-3.5 ${cheered ? 'fill-rose-500 text-rose-500' : 'text-slate-400'}`} />
                    <span>{profile.cheer_count || 0}</span>
                  </button>

                  {isSelf && onOpenRBAC && (
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onOpenRBAC();
                      }}
                      className="px-3 py-1.5 rounded-lg bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-600 hover:to-amber-700 text-white text-xs font-bold flex items-center gap-1 shadow-2xs transition-all cursor-pointer"
                    >
                      <Crown className="w-3.5 h-3.5 fill-white/20" />
                      <span>Gói VIP 👑</span>
                    </button>
                  )}

                  {/* Friendship Button */}
                  {!isSelf && (
                    <>
                      {friendshipStatus === 'none' && (
                        <button
                          type="button"
                          onClick={handleSendFriendRequest}
                          disabled={friendActionLoading}
                          className="px-3 py-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 text-xs font-bold flex items-center gap-1 border border-emerald-200 shadow-2xs transition-colors cursor-pointer"
                        >
                          <UserPlus className="w-3.5 h-3.5" />
                          <span>Kết bạn</span>
                        </button>
                      )}

                      {friendshipStatus === 'pending_sent' && (
                        <span className="px-2.5 py-1.5 rounded-xl bg-slate-100 text-slate-600 text-[11px] font-semibold flex items-center gap-1 border border-slate-200 select-none">
                          <Clock className="w-3 h-3 text-amber-500" />
                          <span>Đã gửi</span>
                        </span>
                      )}

                      {friendshipStatus === 'pending_received' && (
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={handleAcceptFriendRequest}
                            disabled={friendActionLoading}
                            className="px-3 py-1.5 rounded-lg bg-[#1E3A8A] hover:bg-[#172554] text-white text-xs font-bold flex items-center gap-1 shadow-2xs transition-colors cursor-pointer"
                          >
                            <UserCheck className="w-3.5 h-3.5" />
                            <span>Đồng ý</span>
                          </button>
                          <button
                            type="button"
                            onClick={handleDeclineFriendRequest}
                            disabled={friendActionLoading}
                            className="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-rose-50 text-slate-600 hover:text-rose-600 text-xs font-semibold flex items-center gap-1 border border-slate-200 transition-colors cursor-pointer"
                          >
                            <X className="w-3.5 h-3.5" />
                            <span>Từ chối</span>
                          </button>
                        </div>
                      )}

                      {friendshipStatus === 'friends' && (
                        <button
                          type="button"
                          onClick={handleRemoveFriend}
                          disabled={friendActionLoading}
                          className="px-2.5 py-1.5 rounded-lg bg-emerald-50 hover:bg-rose-50 text-emerald-700 hover:text-rose-600 text-xs font-bold flex items-center gap-1 border border-emerald-200 hover:border-rose-200 shadow-2xs transition-colors cursor-pointer group"
                          title="Nhấp để hủy kết bạn"
                        >
                          <UserCheck className="w-3.5 h-3.5 group-hover:hidden" />
                          <UserMinus className="w-3.5 h-3.5 hidden group-hover:inline text-rose-500" />
                          <span className="group-hover:hidden">Bạn bè</span>
                          <span className="hidden group-hover:inline text-rose-600">Hủy</span>
                        </button>
                      )}
                    </>
                  )}

                  {/* Message Button */}
                  {!isSelf && onOpenChat && (
                    <button
                      type="button"
                      onClick={() => {
                        if (targetUserId) {
                          onClose();
                          onOpenChat(targetUserId);
                        } else {
                          alert('Tài khoản này là tài khoản thi đua mẫu, chưa có hộp thư trực tiếp.');
                        }
                      }}
                      className="px-3 py-1.5 rounded-lg bg-[#1E3A8A] hover:bg-[#172554] text-white text-xs font-bold flex items-center gap-1 shadow-2xs transition-colors cursor-pointer"
                    >
                      <MessageSquare className="w-3.5 h-3.5" />
                      <span>Nhắn tin</span>
                    </button>
                  )}
                </div>
              </div>

              {/* Name & School */}
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="text-base font-extrabold text-slate-900">{cleanDisplayName(profile.full_name)}</h3>
                  <span className="px-2 py-0.5 rounded-md bg-amber-50 text-amber-800 border border-amber-200/60 font-semibold text-[10px]">
                    {profile.badge}
                  </span>
                </div>
                <p className="text-xs text-slate-500 mt-0.5">
                  {profile.school_or_org} • Tham gia từ {profile.member_since || '2026'}
                </p>
              </div>

              {/* 4 Stats Grid */}
              <div className="grid grid-cols-4 gap-2 bg-slate-50 p-3 rounded-lg border border-slate-200/80 text-center">
                <div>
                  <div className="text-[10px] text-slate-500">Điểm hiện tại</div>
                  <div className="text-sm font-black text-blue-600 mt-0.5">{profile.current_score}</div>
                </div>
                <div>
                  <div className="text-[10px] text-slate-500">Mục tiêu</div>
                  <div className="text-sm font-black text-slate-800 mt-0.5">{profile.target_score}</div>
                </div>
                <div>
                  <div className="text-[10px] text-slate-500">Chuỗi ngày</div>
                  <div className="text-sm font-black text-orange-600 mt-0.5 flex items-center justify-center gap-0.5">
                    <Flame className="w-3 h-3 fill-orange-500 text-orange-500" />
                    {profile.streak_days}d
                  </div>
                </div>
                <div>
                  <div className="text-[10px] text-slate-500">Tỷ lệ đúng</div>
                  <div className="text-sm font-black text-emerald-600 mt-0.5">{profile.accuracy_pct}%</div>
                </div>
              </div>

              {/* Strengths & Weak Areas */}
              <div className="space-y-2 text-xs">
                {profile.strengths && profile.strengths.length > 0 && (
                  <div>
                    <div className="text-[11px] font-bold text-slate-700 flex items-center gap-1 mb-1">
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                      <span>Thế mạnh kỹ năng:</span>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {profile.strengths.map((s: string, idx: number) => (
                        <span key={idx} className="px-2.5 py-0.5 rounded-lg bg-emerald-50 text-emerald-800 border border-emerald-200/70 text-[11px] font-medium">
                          {s}
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                {profile.weak_areas && profile.weak_areas.length > 0 && (
                  <div className="pt-1">
                    <div className="text-[11px] font-bold text-slate-700 flex items-center gap-1 mb-1">
                      <AlertCircle className="w-3.5 h-3.5 text-amber-600" />
                      <span>Kỹ năng đang cải thiện:</span>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {profile.weak_areas.map((w: string, idx: number) => (
                        <span key={idx} className="px-2.5 py-0.5 rounded-lg bg-amber-50 text-amber-800 border border-amber-200/70 text-[11px] font-medium">
                          {w}
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
