# -*- coding: utf-8 -*-
from datetime import datetime, timedelta
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session
from sqlalchemy import func
from sqlalchemy.exc import IntegrityError
from typing import Annotated, Optional
from database import get_db
import models
import schemas
from auth import get_current_user, get_current_user_optional
from rate_limit import require_ai_quota
from timezone_utils import utc_now, format_vn_time, format_vn_datetime, to_iso_utc

router = APIRouter(prefix="/api/community", tags=["community"])

DEFAULT_GROUPS_SEED = [
    {
        "name": "Target 500–650+ (Cơ bản - Xây gốc)",
        "description": "Nhóm ôn luyện ngữ pháp nền tảng Part 5 và từ vựng thông dụng Part 1, 2.",
        "target_score": "500-650+",
        "members_count": 2,
        "active_online": 1,
        "schedule_info": "Thứ 2, 4, 6 lúc 19:30"
    },
    {
        "name": "Target 700–850+ (Bứt phá điểm cao)",
        "description": "Chiến thuật bẫy Part 3, 4 và xử lý đoạn văn kép Part 7 tốc độ cao.",
        "target_score": "700-850+",
        "members_count": 3,
        "active_online": 1,
        "schedule_info": "Mỗi tối 20:00"
    },
    {
        "name": "Target 900+ (Master TOEIC)",
        "description": "Chinh phục điểm tuyệt đối với các bộ đề thi thử ETS khó nhất.",
        "target_score": "900+",
        "members_count": 1,
        "active_online": 1,
        "schedule_info": "Thứ 3, 5, 7 lúc 21:00"
    },
    {
        "name": "Luyện giải đề ETS mỗi tối 20h",
        "description": "Phòng luyện giải đề bấm giờ thực tế, thảo luận câu sai và giải thích chi tiết.",
        "target_score": "All levels",
        "members_count": 3,
        "active_online": 1,
        "schedule_info": "Mỗi ngày 20:00 - 22:00"
    }
]

DEFAULT_POSTS_SEED = [
    {
        "user_id": 1,
        "author_name": "Trần Quang Trường",
        "author_avatar": "",
        "title": "Kinh nghiệm tự luyện Part 3 & 4 tăng 120 điểm trong 1 tháng",
        "category": "Luyện nghe",
        "content": "Mình từng rất sợ phần hội thoại dài ở Part 3 và bài nói ngắn Part 4 vì người đọc nói nhanh. Sau khi áp dụng phương pháp Dictation hàng ngày kết hợp đọc trước 3 câu hỏi và các lựa chọn trước khi audio phát, điểm nghe của mình đã tăng từ 310 lên 430 chỉ sau 4 tuần. Mọi người chú ý tuyệt đối không dừng lại suy nghĩ câu cũ khi audio đã chuyển sang câu tiếp theo nhé!",
        "likes_count": 24,
        "comments": [
            {
                "user_id": 9,
                "author_name": "Nguyễn Hoàng Nam",
                "author_avatar": "",
                "content": "Chuẩn luôn bạn ơi! Thêm nữa là nếu câu nào lỡ không nghe được thì chọn đáp án khả quan nhất rồi chuyển sang đọc câu tiếp theo ngay, giữ nhịp là yếu tố sống còn ở Part 3-4."
            },
            {
                "user_id": 2,
                "author_name": "Quản trị viên Hệ thống",
                "author_avatar": "",
                "content": "Rất hoan nghênh chia sẻ thực chiến của bạn Trường! Các bạn có thể kết hợp làm bài nghe trong mục Luyện nghe & Dictation của hệ thống để luyện kỹ năng này."
            }
        ]
    },
    {
        "user_id": 2,
        "author_name": "Quản trị viên Hệ thống",
        "author_avatar": "",
        "title": "Tổng hợp chiến thuật và Mẹo giải Part 5 tránh bẫy từ loại và thì",
        "category": "Ngữ pháp & Từ vựng",
        "content": "Chào các bạn! Trong đề ETS 2024-2026, Part 5 có khoảng 14-16 câu hỏi về ngữ pháp căn bản và từ loại. Để đạt tốc độ 30 giây/câu: 1) Xác định ngay vị trí chỗ trống đứng sau giới từ hay mạo từ; 2) Để ý đuôi từ loại danh từ (-tion, -ment, -ance), tính từ (-ive, -able, -al); 3) Chú ý các cặp liên từ đối lập như although + clause vs. despite + noun phrase. Hệ thống đã cập nhật đầy đủ 38 chuyên đề ngữ pháp trong mục Luyện tập để các bạn ôn lại!",
        "likes_count": 46,
        "comments": [
            {
                "user_id": 1,
                "author_name": "Trần Quang Trường",
                "author_avatar": "",
                "content": "Phần bẫy đại từ phản thân em hay bị sai, bài viết phân tích rất rõ ạ!"
            },
            {
                "user_id": 5,
                "author_name": "Nguyen Van Test",
                "author_avatar": "",
                "content": "Mẹo nhìn trước nhìn sau chỗ trống tiết kiệm được rất nhiều thời gian làm bài, cảm ơn admin!"
            }
        ]
    },
    {
        "user_id": 9,
        "author_name": "Nguyễn Hoàng Nam",
        "author_avatar": "",
        "title": "Lộ trình bứt phá Target 800+ và chiến thuật xử lý bài đọc Part 7 Reading",
        "category": "Kinh nghiệm thi",
        "content": "Kinh nghiệm thực chiến đạt 895 TOEIC của mình: Part 7 chiếm tới 54 câu hỏi và là nguyên nhân chính khiến hầu hết thí sinh bị thiếu giờ. Chiến thuật của mình là: chia Part 7 thành 2 chặng. Chặng 1 xử lý nhanh các bài đơn (Single Passages) trong 25 phút. Chặng 2 dành 30 phút cho bài kép và bài ba (Double & Triple Passages). Luôn đọc câu hỏi tìm từ khóa đặc biệt (tên riêng, số tiền, ngày tháng, chức danh) rồi mới quét bài đọc (Scanning). Đừng cố dịch từng câu!",
        "likes_count": 38,
        "comments": [
            {
                "user_id": 5,
                "author_name": "Nguyen Van Test",
                "author_avatar": "",
                "content": "Mình đang kẹt ở mốc 720 vì toàn hết giờ ở 15 câu cuối Part 7. Cảm ơn Nam đã chia sẻ mốc phân bổ thời gian rất chi tiết!"
            },
            {
                "user_id": 1,
                "author_name": "Trần Quang Trường",
                "author_avatar": "",
                "content": "Bài đọc ba nhiều thông tin chéo quá, áp dụng cách quét từ khóa ngày tháng của anh Nam đỡ rối hơn hẳn."
            }
        ]
    },
    {
        "user_id": 5,
        "author_name": "Nguyen Van Test",
        "author_avatar": "",
        "title": "50+ Collocations hay gặp nhất trong đề ETS 2024-2026",
        "category": "Ngữ pháp & Từ vựng",
        "content": "Hôm nay mình tổng hợp lại các cụm từ Collocations hay xuất hiện nhất trong các đề thi ETS gần đây: 'meet the deadline' (kịp hạn), 'conduct a survey' (tiến hành khảo sát), 'express concern' (bày tỏ quan ngại), 'highly recommended' (được đánh giá cao), 'substantially increase' (tăng đáng kể). Học theo cụm giúp chúng ta phản xạ câu hỏi Part 5 chỉ trong 5 giây mà không cần dịch nghĩa từng từ!",
        "likes_count": 31,
        "comments": [
            {
                "user_id": 2,
                "author_name": "Quản trị viên Hệ thống",
                "author_avatar": "",
                "content": "Rất hữu ích! Bạn có thể lưu các từ này vào Giỏ từ vựng cá nhân trên web để ôn lại theo thuật toán Spaced Repetition nhé."
            }
        ]
    },
    {
        "user_id": 1,
        "author_name": "Trần Quang Trường",
        "author_avatar": "",
        "title": "Phương pháp Dictation hàng ngày giúp tai nhạy âm sau 2 tuần",
        "category": "Luyện nghe",
        "content": "Nhiều bạn thắc mắc vì sao đọc transcript thì hiểu mà khi làm bài thi lại không bắt kịp âm. Lý do là hiện tượng nối âm (linking) và nuốt âm (reduction) của người bản xứ. Phương pháp nghe chép chính tả Dictation hàng ngày buộc não bộ phải tập trung từng âm tiết. Mỗi ngày mình chỉ cần chép 5-10 câu ngắn trong mục Dictation của web, sau 2 tuần điểm Part 2 của mình đã tăng rõ rệt từ 18/25 lên 23/25.",
        "likes_count": 29,
        "comments": [
            {
                "user_id": 9,
                "author_name": "Nguyễn Hoàng Nam",
                "author_avatar": "",
                "content": "Đồng ý 100%! Nghe chép chính tả là cách trị dứt điểm thói quen 'đoán mò' khi nghe."
            }
        ]
    },
    {
        "user_id": 2,
        "author_name": "Quản trị viên Hệ thống",
        "author_avatar": "",
        "title": "Tìm bạn học cùng giải đề ETS 2024-2026 mỗi tối 20h qua Zoom",
        "category": "Tìm bạn học",
        "content": "Nhóm học tập đang mở thêm phòng luyện giải đề thi thử ETS 2024-2026 bấm giờ nghiêm túc 120 phút mỗi tối từ 20:00 đến 22:00. Mục tiêu nhóm từ 650 đến 850+. Sau khi làm đề sẽ cùng nhau chữa câu sai, giải thích ngữ pháp và chia sẻ transcript nghe. Các bạn bấm 'Tham gia' nhóm 'Luyện giải đề ETS mỗi tối 20h' ở cột bên phải để nhận thông báo nhé!",
        "likes_count": 52,
        "comments": [
            {
                "user_id": 1,
                "author_name": "Trần Quang Trường",
                "author_avatar": "",
                "content": "Em vừa tham gia nhóm rồi ạ, tối nay hẹn mọi người 20h nhé!"
            },
            {
                "user_id": 5,
                "author_name": "Nguyen Van Test",
                "author_avatar": "",
                "content": "Cho mình đăng ký 1 slot với nhé!"
            }
        ]
    }
]

def ensure_initial_posts(db: Session):
    # Seed real posts if they do not exist (batched lookups)
    seed_titles = [p_data["title"] for p_data in DEFAULT_POSTS_SEED]
    existing_by_title = {
        p.title: p
        for p in db.query(models.CommunityPost)
        .filter(models.CommunityPost.title.in_(seed_titles))
        .all()
    }
    missing_seeds = [p for p in DEFAULT_POSTS_SEED if p["title"] not in existing_by_title]
    users_by_id = {}
    if missing_seeds:
        needed_uids = {p["user_id"] for p in missing_seeds}
        for p in missing_seeds:
            needed_uids.update(c["user_id"] for c in p.get("comments", []))
        if needed_uids:
            users_by_id = {
                u.id: u
                for u in db.query(models.User).filter(models.User.id.in_(needed_uids)).all()
            }

    for p_data in DEFAULT_POSTS_SEED:
        existing = existing_by_title.get(p_data["title"])
        if not existing:
            user = users_by_id.get(p_data["user_id"])
            if user is None:
                continue
            author_name = user.full_name if user else p_data["author_name"]
            author_avatar = user.avatar_url if user and user.avatar_url else p_data["author_avatar"]
            new_p = models.CommunityPost(
                user_id=p_data["user_id"],
                author_name=author_name,
                author_avatar=author_avatar,
                title=p_data["title"],
                content=p_data["content"],
                category=p_data["category"],
                likes_count=p_data.get("likes_count", 0)
            )
            db.add(new_p)
            db.commit()
            db.refresh(new_p)

            # Add comments
            comments_count = 0
            for c_data in p_data.get("comments", []):
                c_user = users_by_id.get(c_data["user_id"])
                if c_user is None:
                    continue
                c_name = c_user.full_name if c_user else c_data["author_name"]
                c_avatar = c_user.avatar_url if c_user and c_user.avatar_url else c_data["author_avatar"]
                comm = models.PostComment(
                    post_id=new_p.id,
                    user_id=c_data["user_id"],
                    author_name=c_name,
                    author_avatar=c_avatar,
                    content=c_data["content"]
                )
                db.add(comm)
                comments_count += 1
            new_p.comments_count = comments_count
            db.commit()
        else:
            if existing.category != p_data["category"]:
                existing.category = p_data["category"]
                db.commit()

def ensure_initial_groups(db: Session):
    count = db.query(models.StudyGroup).count()
    if count == 0:
        created_groups = []
        for g_data in DEFAULT_GROUPS_SEED:
            grp = models.StudyGroup(
                name=g_data["name"],
                description=g_data["description"],
                target_score=g_data["target_score"],
                members_count=g_data["members_count"],
                active_online=g_data["active_online"],
                schedule_info=g_data["schedule_info"],
                is_active=True
            )
            db.add(grp)
            created_groups.append(grp)
        try:
            db.commit()
        except Exception:
            db.rollback()
            return

        existing_uids = {
            uid for (uid,) in db.query(models.User.id).filter(models.User.id.in_([2, 5, 9])).all()
        }
        if not existing_uids:
            return
        seed_memberships_by_idx = {
            0: [(2, "admin")],
            1: [(2, "admin"), (5, "member")],
            2: [(2, "admin"), (9, "member")],
            3: [(2, "admin"), (5, "member")]
        }
        for idx, grp in enumerate(created_groups):
            for uid, role in seed_memberships_by_idx.get(idx, []):
                if uid not in existing_uids:
                    continue
                m_exist = db.query(models.StudyGroupMember).filter(
                    models.StudyGroupMember.group_id == grp.id,
                    models.StudyGroupMember.user_id == uid
                ).first()
                if not m_exist:
                    db.add(models.StudyGroupMember(group_id=grp.id, user_id=uid, role=role))
        try:
            db.commit()
        except Exception:
            db.rollback()

@router.get("/groups")
def get_study_groups(
    limit: Annotated[int, Query(ge=1, le=200)] = 50,
    offset: Annotated[int, Query(ge=0)] = 0,
    user = Depends(get_current_user_optional),
    db: Session = Depends(get_db)
):
    ensure_initial_groups(db)
    base_q = db.query(models.StudyGroup).filter(models.StudyGroup.is_active == True)
    total_groups = base_q.count()
    groups = base_q.order_by(models.StudyGroup.members_count.desc(), models.StudyGroup.id.asc()).offset(offset).limit(limit).all()

    user_joined_group_ids = set()
    if user:
        joined_records = db.query(models.StudyGroupMember.group_id).filter(
            models.StudyGroupMember.user_id == user.id
        ).limit(500).all()
        user_joined_group_ids = {r[0] for r in joined_records}

    group_ids = [g.id for g in groups]
    member_counts_by_group = dict(
        db.query(
            models.StudyGroupMember.group_id,
            func.count(models.StudyGroupMember.id),
        )
        .filter(models.StudyGroupMember.group_id.in_(group_ids))
        .group_by(models.StudyGroupMember.group_id)
        .all()
    ) if group_ids else {}

    result = []
    for g in groups:
        actual_members = int(member_counts_by_group.get(g.id, 0) or 0)
        effective_count = max(actual_members, g.members_count if g.members_count is not None else 0)
        is_joined = (g.id in user_joined_group_ids)

        result.append({
            "id": g.id,
            "name": g.name,
            "description": g.description,
            "target_score": g.target_score,
            "members": f"{effective_count:,}",
            "members_count": effective_count,
            "active": f"{g.active_online or 1} online",
            "active_online": g.active_online or 1,
            "schedule_info": g.schedule_info,
            "creator_id": g.creator_id,
            "is_joined": is_joined,
            "created_at": format_vn_time(g.created_at, "%d/%m/%Y") if g.created_at else ""
        })

    return {
        "total": total_groups,
        "groups": result
    }

@router.post("/groups/{group_id}/join")
def join_study_group(
    group_id: int,
    user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    grp = db.query(models.StudyGroup).filter(models.StudyGroup.id == group_id).first()
    if not grp:
        raise HTTPException(status_code=404, detail="Nhóm học không tồn tại")

    existing = db.query(models.StudyGroupMember).filter(
        models.StudyGroupMember.group_id == group_id,
        models.StudyGroupMember.user_id == user.id
    ).first()
    if not existing:
        try:
            new_m = models.StudyGroupMember(group_id=group_id, user_id=user.id, role="member")
            db.add(new_m)
            db.flush()
        except IntegrityError:
            db.rollback()
            grp = db.query(models.StudyGroup).filter(models.StudyGroup.id == group_id).first()
            if not grp:
                raise HTTPException(status_code=404, detail="Nhóm học không tồn tại")

    real_count = db.query(models.StudyGroupMember).filter(
        models.StudyGroupMember.group_id == group_id
    ).count()
    grp.members_count = real_count
    db.commit()

    return {
        "status": "success",
        "message": f"Bạn đã tham gia nhóm '{grp.name}' thành công!",
        "new_members_count": grp.members_count,
        "is_joined": True
    }

@router.post("/groups/{group_id}/leave")
def leave_study_group(
    group_id: int,
    user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    grp = db.query(models.StudyGroup).filter(models.StudyGroup.id == group_id).first()
    if not grp:
        raise HTTPException(status_code=404, detail="Nhóm học không tồn tại")

    existing = db.query(models.StudyGroupMember).filter(
        models.StudyGroupMember.group_id == group_id,
        models.StudyGroupMember.user_id == user.id
    ).first()
    if existing:
        db.delete(existing)
        db.flush()

    real_count = db.query(models.StudyGroupMember).filter(
        models.StudyGroupMember.group_id == group_id
    ).count()
    grp.members_count = real_count
    db.commit()

    return {
        "status": "success",
        "message": f"Bạn đã rời khỏi nhóm '{grp.name}'.",
        "new_members_count": grp.members_count,
        "is_joined": False
    }

@router.get("/posts")
def get_posts(
    limit: Annotated[int, Query(ge=1, le=200)] = 50,
    offset: Annotated[int, Query(ge=0)] = 0,
    user = Depends(get_current_user_optional),
    db: Session = Depends(get_db)
):
    ensure_initial_posts(db)
    from community_moderation import visible_posts
    posts = visible_posts(db.query(models.CommunityPost), db).order_by(models.CommunityPost.created_at.desc()).offset(offset).limit(limit).all()
    post_ids = [p.id for p in posts]
    comments_by_post = {pid: [] for pid in post_ids}
    user_liked_post_ids = set()
    if user and post_ids:
        liked_rows = db.query(models.PostLike.post_id).filter(
            models.PostLike.user_id == user.id,
            models.PostLike.post_id.in_(post_ids)
        ).limit(500).all()
        user_liked_post_ids = {r[0] for r in liked_rows}
    if post_ids:
        all_comments = db.query(models.PostComment).filter(
            models.PostComment.post_id.in_(post_ids)
        ).order_by(models.PostComment.created_at.asc()).all()
        for c in all_comments:
            if c.post_id in comments_by_post:
                comments_by_post[c.post_id].append(c)
    result = []
    for p in posts:
        comments = comments_by_post.get(p.id, [])
        result.append({
            "id": p.id,
            "author_id": p.user_id,
            "author_name": p.author_name,
            "author_avatar": p.author_avatar,
            "title": p.title,
            "content": p.content,
            "question": p.question,
            "category": p.category,
            "likes_count": p.likes_count or 0,
            "user_has_liked": (p.id in user_liked_post_ids),
            "comments_count": len(comments),
            "created_at": format_vn_time(p.created_at, "%d/%m/%Y") if p.created_at else "",
            "created_at_raw": to_iso_utc(p.created_at),
            "comments": [
                {
                    "id": c.id,
                    "author_id": c.user_id,
                    "author_name": c.author_name,
                    "author_avatar": c.author_avatar,
                    "content": c.content,
                    "created_at": format_vn_datetime(c.created_at) if c.created_at else "",
                    "created_at_raw": to_iso_utc(c.created_at)
                }
                for c in comments
            ]
        })
    total_learners = db.query(models.User).count()
    return {
        "posts": result,
        "total_posts": len(result),
        "total_learners": total_learners
    }

@router.post("/posts")
def create_post(
    data: schemas.CommunityPostCreate,
    user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    from community_moderation import validate_content, sanitize_user_text
    norm_title = sanitize_user_text(data.title)
    norm_content = sanitize_user_text(data.content)
    if not norm_title or not norm_content:
        raise HTTPException(status_code=400, detail="Tiêu đề và nội dung bài viết không hợp lệ.")
    validate_content(norm_title, field_label="Tiêu đề bài viết")
    validate_content(norm_content, field_label="Nội dung bài viết")
    recent_cutoff = utc_now() - timedelta(seconds=120)
    recent_posts = db.query(models.CommunityPost).filter(
        models.CommunityPost.user_id == user.id,
        models.CommunityPost.created_at >= recent_cutoff
    ).limit(50).all()
    if any(
        (p.title or "").strip() == norm_title and (p.content or "").strip() == norm_content
        for p in recent_posts
    ):
        raise HTTPException(
            status_code=409,
            detail="Bạn vừa đăng bài viết có nội dung tương tự. Vui lòng đợi một lát trước khi đăng lại."
        )

    post = models.CommunityPost(
        user_id=user.id,
        author_name=user.full_name,
        author_avatar=user.avatar_url,
        title=norm_title,
        content=norm_content,
        question=data.question.model_dump() if data.question else None,
        category=data.category
    )
    db.add(post)
    db.commit()
    db.refresh(post)
    return {
        "status": "success",
        "message": "Bài viết đã được đăng tải thành công",
        "post": {
            "id": post.id,
            "author_id": post.user_id,
            "author_name": post.author_name,
            "author_avatar": post.author_avatar,
            "title": post.title,
            "content": post.content,
            "question": post.question,
            "category": post.category,
            "likes_count": post.likes_count or 0,
            "comments_count": 0,
            "created_at": format_vn_time(post.created_at, "%d/%m/%Y") if post.created_at else "Hôm nay",
            "created_at_raw": to_iso_utc(post.created_at),
            "comments": []
        }
    }

@router.post("/posts/{post_id}/comments")
def add_comment(
    post_id: int,
    data: schemas.CommunityCommentCreate,
    user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    from community_moderation import post_removed, validate_content, sanitize_user_text
    clean_comment = sanitize_user_text(data.content)
    if not clean_comment:
        raise HTTPException(status_code=400, detail="Nội dung bình luận không hợp lệ.")
    validate_content(clean_comment, field_label="Nội dung bình luận")

    post = db.query(models.CommunityPost).filter(models.CommunityPost.id == post_id).first()
    if not post or post_removed(db, post_id):
        raise HTTPException(status_code=404, detail="Bài viết không tồn tại")

    comment = models.PostComment(
        post_id=post.id,
        user_id=user.id,
        author_name=user.full_name,
        author_avatar=user.avatar_url,
        content=clean_comment
    )
    db.add(comment)
    db.query(models.CommunityPost).filter(models.CommunityPost.id == post.id).update(
        {models.CommunityPost.comments_count: func.coalesce(models.CommunityPost.comments_count, 0) + 1},
        synchronize_session=False,
    )
    db.commit()
    db.refresh(comment)
    return {
        "status": "success",
        "message": "Bình luận đã được gửi",
        "comment": {
            "id": comment.id,
            "author_id": comment.user_id,
            "author_name": comment.author_name,
            "author_avatar": comment.author_avatar,
            "content": comment.content,
            "created_at": format_vn_datetime(comment.created_at) if comment.created_at else "Vừa xong",
            "created_at_raw": to_iso_utc(comment.created_at)
        }
    }

@router.post("/posts/{post_id}/like")
def like_post(
    post_id: int,
    user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    post = db.query(models.CommunityPost).filter(models.CommunityPost.id == post_id).first()
    from community_moderation import post_removed
    if not post or post_removed(db, post_id):
        raise HTTPException(status_code=404, detail="Bài viết không tồn tại")
    
    existing_like = db.query(models.PostLike).filter(
        models.PostLike.post_id == post_id,
        models.PostLike.user_id == user.id
    ).first()

    if existing_like:
        # Bỏ thích (Unlike)
        db.delete(existing_like)
        db.flush()
        actual_likes = db.query(models.PostLike).filter(models.PostLike.post_id == post_id).count()
        post.likes_count = actual_likes
        db.commit()
        return {"likes_count": post.likes_count, "liked": False, "message": "Đã bỏ thích bài viết"}
    else:
        # Thích bài viết (Like)
        try:
            new_like = models.PostLike(post_id=post_id, user_id=user.id)
            db.add(new_like)
            db.flush()
        except IntegrityError:
            db.rollback()
            actual_likes = db.query(models.PostLike).filter(models.PostLike.post_id == post_id).count()
            return {"likes_count": actual_likes, "liked": True, "message": "Đã thích bài viết"}
        actual_likes = db.query(models.PostLike).filter(models.PostLike.post_id == post_id).count()
        post.likes_count = actual_likes
        db.commit()
        return {"likes_count": post.likes_count, "liked": True, "message": "Đã thích bài viết"}

@router.post("/posts/{post_id}/ai-suggest", dependencies=[Depends(require_ai_quota)])
def suggest_community_post_ai_reply(
    post_id: int,
    user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    post = db.query(models.CommunityPost).filter(models.CommunityPost.id == post_id).first()
    from community_moderation import post_removed
    if not post or post_removed(db, post_id):
        raise HTTPException(status_code=404, detail="Bài viết không tồn tại")
    from ai_enhancements import generate_community_ai_suggestion
    return generate_community_ai_suggestion(db, post)
