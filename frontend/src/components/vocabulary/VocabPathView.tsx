import React, { useState, useEffect, useRef } from 'react';
import {
  Trophy,
  Star,
  CheckCircle2,
  Lock,
  Sparkles,
  BookOpen,
  Headphones,
  ArrowDown,
  FastForward,
  X,
  Share2,
  Check
} from 'lucide-react';
import { VocabLessonNode, VocabUserProgress } from '../../types/vocabDuo';
import { useSafeTimers } from '../../hooks/useSafeTimers';
import { copyTextToClipboard, buildVocabDeeplink } from '../../utils/deeplink';

interface VocabPathViewProps {
  progress: VocabUserProgress;
  onSelectNode: (node: VocabLessonNode) => void;
  onUnlockNext?: () => void;
  onFastPass?: (unitId: string, unitIndex: number) => void;
  onFastPassNode?: (node: VocabLessonNode) => void;
}

export interface VocabUnitDef {
  id: string;
  unitIndex: number;
  doorNumber: number;
  title: string;
  subtopic: string;
  description: string;
  themeColor: string;
  nodes: VocabLessonNode[];
}

export const VOCAB_UNITS: VocabUnitDef[] = [
  {
    "id": "unit_1",
    "unitIndex": 1,
    "doorNumber": 3,
    "title": "Unit 1: Hợp đồng & Đàm phán",
    "subtopic": "Nắm vững các thuật ngữ pháp lý cơ bản",
    "description": "Nắm vững các thuật ngữ pháp lý cơ bản, đàm phán hợp đồng thương mại.",
    "themeColor": "green",
    "nodes": [
      {
        "id": "v_u1_n1",
        "topicId": "contract",
        "unitIndex": 1,
        "nodeIndex": 0,
        "type": "comprehensive",
        "title": "Thuật ngữ Hợp đồng",
        "subtitle": "Khái niệm & từ loại cốt lõi",
        "wordCount": 8,
        "xpReward": 20
      },
      {
        "id": "v_u1_n2",
        "topicId": "contract",
        "unitIndex": 1,
        "nodeIndex": 1,
        "type": "comprehensive",
        "title": "Luyện phản xạ từ",
        "subtitle": "Trắc nghiệm nghĩa tiếng Việt",
        "wordCount": 8,
        "xpReward": 25
      },
      {
        "id": "v_u1_n3",
        "topicId": "contract",
        "unitIndex": 1,
        "nodeIndex": 2,
        "type": "comprehensive",
        "title": "Luyện đọc phát âm",
        "subtitle": "Luyện phát âm chuẩn với Micro (70+)",
        "wordCount": 5,
        "xpReward": 35
      },
      {
        "id": "v_u1_n4",
        "topicId": "contract",
        "unitIndex": 1,
        "nodeIndex": 3,
        "type": "comprehensive",
        "title": "Kiểm tra Chốt Unit 1",
        "subtitle": "Đánh giá độ thuần thục",
        "wordCount": 10,
        "xpReward": 50
      }
    ]
  },
  {
    "id": "unit_2",
    "unitIndex": 2,
    "doorNumber": 6,
    "title": "Unit 2: Văn phòng & Công sở",
    "subtopic": "Giao tiếp công sở",
    "description": "Giao tiếp công sở, thông báo nội bộ và quản trị quy trình hành chính.",
    "themeColor": "blue",
    "nodes": [
      {
        "id": "v_u2_n1",
        "topicId": "office",
        "unitIndex": 2,
        "nodeIndex": 0,
        "type": "comprehensive",
        "title": "Thiết bị & Quy trình",
        "subtitle": "Từ vựng văn phòng phẩm",
        "wordCount": 8,
        "xpReward": 20
      },
      {
        "id": "v_u2_n2",
        "topicId": "office",
        "unitIndex": 2,
        "nodeIndex": 1,
        "type": "comprehensive",
        "title": "Luyện phản xạ công sở",
        "subtitle": "Phản xạ từ vựng văn phòng",
        "wordCount": 8,
        "xpReward": 25
      },
      {
        "id": "v_u2_n3",
        "topicId": "office",
        "unitIndex": 2,
        "nodeIndex": 2,
        "type": "comprehensive",
        "title": "Luyện đọc phát âm",
        "subtitle": "Phát âm chuẩn thuật ngữ công sở (70+)",
        "wordCount": 5,
        "xpReward": 35
      },
      {
        "id": "v_u2_n4",
        "topicId": "office",
        "unitIndex": 2,
        "nodeIndex": 3,
        "type": "comprehensive",
        "title": "Kiểm tra Chốt Unit 2",
        "subtitle": "Thử thách tổng hợp",
        "wordCount": 10,
        "xpReward": 50
      }
    ]
  },
  {
    "id": "unit_3",
    "unitIndex": 3,
    "doorNumber": 9,
    "title": "Unit 3: Kinh doanh & Tài chính",
    "subtopic": "Báo cáo doanh thu",
    "description": "Báo cáo doanh thu, đầu tư chứng khoán và quản lý dòng tiền.",
    "themeColor": "purple",
    "nodes": [
      {
        "id": "v_u3_n1",
        "topicId": "finance",
        "unitIndex": 3,
        "nodeIndex": 0,
        "type": "comprehensive",
        "title": "Thuật ngữ Kế toán",
        "subtitle": "Doanh thu, chi phí, lợi nhuận",
        "wordCount": 8,
        "xpReward": 20
      },
      {
        "id": "v_u3_n2",
        "topicId": "finance",
        "unitIndex": 3,
        "nodeIndex": 1,
        "type": "comprehensive",
        "title": "Giao dịch Ngân hàng",
        "subtitle": "Thanh toán & tín dụng",
        "wordCount": 8,
        "xpReward": 25
      },
      {
        "id": "v_u3_n3",
        "topicId": "finance",
        "unitIndex": 3,
        "nodeIndex": 2,
        "type": "comprehensive",
        "title": "Luyện đọc phát âm",
        "subtitle": "Phát âm chuẩn từ vựng tài chính (70+)",
        "wordCount": 5,
        "xpReward": 35
      },
      {
        "id": "v_u3_n4",
        "topicId": "finance",
        "unitIndex": 3,
        "nodeIndex": 3,
        "type": "comprehensive",
        "title": "Kiểm tra Chốt Unit 3",
        "subtitle": "Chứng chỉ thành thạo",
        "wordCount": 10,
        "xpReward": 50
      }
    ]
  },
  {
    "id": "unit_4",
    "unitIndex": 4,
    "doorNumber": 12,
    "title": "Unit 4: Nhân sự & Tuyển dụng",
    "subtopic": "Quy trình phỏng vấn",
    "description": "Quy trình phỏng vấn, hồ sơ xin việc, chế độ đãi ngộ và phát triển nhân tài.",
    "themeColor": "pink",
    "nodes": [
      {
        "id": "v_u4_n1",
        "topicId": "personnel",
        "unitIndex": 4,
        "nodeIndex": 0,
        "type": "comprehensive",
        "title": "Tuyển dụng & Phỏng vấn",
        "subtitle": "CV, ứng viên và tiêu chuẩn",
        "wordCount": 8,
        "xpReward": 20
      },
      {
        "id": "v_u4_n2",
        "topicId": "personnel",
        "unitIndex": 4,
        "nodeIndex": 1,
        "type": "comprehensive",
        "title": "Lương bổng & Đãi ngộ",
        "subtitle": "Chế độ phúc lợi & thăng tiến",
        "wordCount": 8,
        "xpReward": 25
      },
      {
        "id": "v_u4_n3",
        "topicId": "personnel",
        "unitIndex": 4,
        "nodeIndex": 2,
        "type": "comprehensive",
        "title": "Luyện đọc phát âm",
        "subtitle": "Phát âm chuẩn thuật ngữ nhân sự (70+)",
        "wordCount": 5,
        "xpReward": 35
      },
      {
        "id": "v_u4_n4",
        "topicId": "personnel",
        "unitIndex": 4,
        "nodeIndex": 3,
        "type": "comprehensive",
        "title": "Kiểm tra Chốt Unit 4",
        "subtitle": "Thử thách tổng hợp",
        "wordCount": 10,
        "xpReward": 50
      }
    ]
  },
  {
    "id": "unit_5",
    "unitIndex": 5,
    "doorNumber": 15,
    "title": "Unit 5: Du lịch & Khách sạn",
    "subtopic": "Vé máy bay",
    "description": "Vé máy bay, thủ tục sân bay, đặt phòng khách sạn và lịch trình di chuyển.",
    "themeColor": "green",
    "nodes": [
      {
        "id": "v_u5_n1",
        "topicId": "travel",
        "unitIndex": 5,
        "nodeIndex": 0,
        "type": "comprehensive",
        "title": "Hàng không & Chuyến bay",
        "subtitle": "Đặt vé & thủ tục sân bay",
        "wordCount": 8,
        "xpReward": 20
      },
      {
        "id": "v_u5_n2",
        "topicId": "travel",
        "unitIndex": 5,
        "nodeIndex": 1,
        "type": "comprehensive",
        "title": "Lưu trú Khách sạn",
        "subtitle": "Dịch vụ & nhận phòng",
        "wordCount": 8,
        "xpReward": 25
      },
      {
        "id": "v_u5_n3",
        "topicId": "travel",
        "unitIndex": 5,
        "nodeIndex": 2,
        "type": "comprehensive",
        "title": "Luyện đọc phát âm",
        "subtitle": "Phát âm chuẩn từ vựng du lịch (70+)",
        "wordCount": 5,
        "xpReward": 35
      },
      {
        "id": "v_u5_n4",
        "topicId": "travel",
        "unitIndex": 5,
        "nodeIndex": 3,
        "type": "comprehensive",
        "title": "Kiểm tra Chốt Unit 5",
        "subtitle": "Thử thách tổng hợp",
        "wordCount": 10,
        "xpReward": 50
      }
    ]
  },
  {
    "id": "unit_6",
    "unitIndex": 6,
    "doorNumber": 18,
    "title": "Unit 6: Nhà hàng & Sự kiện",
    "subtopic": "Đặt bàn tiệc",
    "description": "Đặt bàn tiệc, thực đơn ẩm thực, tổ chức hội nghị và đón tiếp khách VIP.",
    "themeColor": "blue",
    "nodes": [
      {
        "id": "v_u6_n1",
        "topicId": "dining",
        "unitIndex": 6,
        "nodeIndex": 0,
        "type": "comprehensive",
        "title": "Thực đơn & Đặt bàn",
        "subtitle": "Món ăn, đồ uống & gọi món",
        "wordCount": 8,
        "xpReward": 20
      },
      {
        "id": "v_u6_n2",
        "topicId": "dining",
        "unitIndex": 6,
        "nodeIndex": 1,
        "type": "comprehensive",
        "title": "Tiệc & Sự kiện",
        "subtitle": "Hội nghị & tiệc chiêu đãi",
        "wordCount": 8,
        "xpReward": 25
      },
      {
        "id": "v_u6_n3",
        "topicId": "dining",
        "unitIndex": 6,
        "nodeIndex": 2,
        "type": "comprehensive",
        "title": "Luyện đọc phát âm",
        "subtitle": "Phát âm chuẩn thực đơn & món ăn (70+)",
        "wordCount": 5,
        "xpReward": 35
      },
      {
        "id": "v_u6_n4",
        "topicId": "dining",
        "unitIndex": 6,
        "nodeIndex": 3,
        "type": "comprehensive",
        "title": "Kiểm tra Chốt Unit 6",
        "subtitle": "Thử thách tổng hợp",
        "wordCount": 10,
        "xpReward": 50
      }
    ]
  },
  {
    "id": "unit_7",
    "unitIndex": 7,
    "doorNumber": 21,
    "title": "Unit 7: Marketing & Tiếp thị",
    "subtopic": "Chiến dịch quảng cáo",
    "description": "Chiến dịch quảng cáo, nghiên cứu thị trường, tiếp cận khách hàng và thương hiệu.",
    "themeColor": "purple",
    "nodes": [
      {
        "id": "v_u7_n1",
        "topicId": "marketing",
        "unitIndex": 7,
        "nodeIndex": 0,
        "type": "comprehensive",
        "title": "Nghiên cứu Thị trường",
        "subtitle": "Thị hiếu & khách hàng mục tiêu",
        "wordCount": 8,
        "xpReward": 20
      },
      {
        "id": "v_u7_n2",
        "topicId": "marketing",
        "unitIndex": 7,
        "nodeIndex": 1,
        "type": "comprehensive",
        "title": "Chiến dịch Quảng cáo",
        "subtitle": "Khuyến mãi & truyền thông",
        "wordCount": 8,
        "xpReward": 25
      },
      {
        "id": "v_u7_n3",
        "topicId": "marketing",
        "unitIndex": 7,
        "nodeIndex": 2,
        "type": "comprehensive",
        "title": "Luyện đọc phát âm",
        "subtitle": "Phát âm chuẩn thuật ngữ quảng cáo (70+)",
        "wordCount": 5,
        "xpReward": 35
      },
      {
        "id": "v_u7_n4",
        "topicId": "marketing",
        "unitIndex": 7,
        "nodeIndex": 3,
        "type": "comprehensive",
        "title": "Kiểm tra Chốt Unit 7",
        "subtitle": "Thử thách tổng hợp",
        "wordCount": 10,
        "xpReward": 50
      }
    ]
  },
  {
    "id": "unit_8",
    "unitIndex": 8,
    "doorNumber": 24,
    "title": "Unit 8: Kỹ thuật & Thiết bị",
    "subtopic": "Hệ thống máy tính",
    "description": "Hệ thống máy tính, phần mềm văn phòng, khắc phục sự cố và bảo mật số.",
    "themeColor": "pink",
    "nodes": [
      {
        "id": "v_u8_n1",
        "topicId": "technology",
        "unitIndex": 8,
        "nodeIndex": 0,
        "type": "comprehensive",
        "title": "Phần mềm & Hệ thống",
        "subtitle": "Cài đặt & dữ liệu số",
        "wordCount": 8,
        "xpReward": 20
      },
      {
        "id": "v_u8_n2",
        "topicId": "technology",
        "unitIndex": 8,
        "nodeIndex": 1,
        "type": "comprehensive",
        "title": "Bảo trì & Thiết bị",
        "subtitle": "Sửa chữa & khắc phục sự cố",
        "wordCount": 8,
        "xpReward": 25
      },
      {
        "id": "v_u8_n3",
        "topicId": "technology",
        "unitIndex": 8,
        "nodeIndex": 2,
        "type": "comprehensive",
        "title": "Luyện đọc phát âm",
        "subtitle": "Phát âm chuẩn thuật ngữ IT (70+)",
        "wordCount": 5,
        "xpReward": 35
      },
      {
        "id": "v_u8_n4",
        "topicId": "technology",
        "unitIndex": 8,
        "nodeIndex": 3,
        "type": "comprehensive",
        "title": "Kiểm tra Chốt Unit 8",
        "subtitle": "Thử thách tổng hợp",
        "wordCount": 10,
        "xpReward": 50
      }
    ]
  },
  {
    "id": "unit_9",
    "unitIndex": 9,
    "doorNumber": 27,
    "title": "Unit 9: Mua sắm & Tiêu dùng",
    "subtopic": "Thương mại bán lẻ",
    "description": "Thương mại bán lẻ, ưu đãi giảm giá, thanh toán hóa đơn và chính sách đổi trả.",
    "themeColor": "green",
    "nodes": [
      {
        "id": "v_u9_n1",
        "topicId": "shopping",
        "unitIndex": 9,
        "nodeIndex": 0,
        "type": "comprehensive",
        "title": "Cửa hàng & Bán lẻ",
        "subtitle": "Giá cả, hóa đơn & thanh toán",
        "wordCount": 8,
        "xpReward": 20
      },
      {
        "id": "v_u9_n2",
        "topicId": "shopping",
        "unitIndex": 9,
        "nodeIndex": 1,
        "type": "comprehensive",
        "title": "Đổi trả & Hậu mãi",
        "subtitle": "Hoàn tiền & dịch vụ khách hàng",
        "wordCount": 8,
        "xpReward": 25
      },
      {
        "id": "v_u9_n3",
        "topicId": "shopping",
        "unitIndex": 9,
        "nodeIndex": 2,
        "type": "comprehensive",
        "title": "Luyện đọc phát âm",
        "subtitle": "Phát âm chuẩn từ vựng mua sắm (70+)",
        "wordCount": 5,
        "xpReward": 35
      },
      {
        "id": "v_u9_n4",
        "topicId": "shopping",
        "unitIndex": 9,
        "nodeIndex": 3,
        "type": "comprehensive",
        "title": "Kiểm tra Chốt Unit 9",
        "subtitle": "Thử thách tổng hợp",
        "wordCount": 10,
        "xpReward": 50
      }
    ]
  },
  {
    "id": "unit_10",
    "unitIndex": 10,
    "doorNumber": 30,
    "title": "Unit 10: Giải trí & Nghệ thuật",
    "subtopic": "Sự kiện âm nhạc",
    "description": "Sự kiện âm nhạc, bảo tàng triển lãm, rạp chiếu phim và truyền thông đại chúng.",
    "themeColor": "blue",
    "nodes": [
      {
        "id": "v_u10_n1",
        "topicId": "entertainment",
        "unitIndex": 10,
        "nodeIndex": 0,
        "type": "comprehensive",
        "title": "Sự kiện Nghệ thuật",
        "subtitle": "Bảo tàng, hòa nhạc & vé xem",
        "wordCount": 8,
        "xpReward": 20
      },
      {
        "id": "v_u10_n2",
        "topicId": "entertainment",
        "unitIndex": 10,
        "nodeIndex": 1,
        "type": "comprehensive",
        "title": "Truyền thông & Báo chí",
        "subtitle": "Phát thanh, truyền hình & tin tức",
        "wordCount": 8,
        "xpReward": 25
      },
      {
        "id": "v_u10_n3",
        "topicId": "entertainment",
        "unitIndex": 10,
        "nodeIndex": 2,
        "type": "comprehensive",
        "title": "Luyện đọc phát âm",
        "subtitle": "Phát âm chuẩn từ vựng nghệ thuật (70+)",
        "wordCount": 5,
        "xpReward": 35
      },
      {
        "id": "v_u10_n4",
        "topicId": "entertainment",
        "unitIndex": 10,
        "nodeIndex": 3,
        "type": "comprehensive",
        "title": "Kiểm tra Chốt Unit 10",
        "subtitle": "Thử thách tổng hợp",
        "wordCount": 10,
        "xpReward": 50
      }
    ]
  },
  {
    "id": "unit_11",
    "unitIndex": 11,
    "doorNumber": 33,
    "title": "Unit 11: Y tế & Sức khỏe",
    "subtopic": "Khám chữa bệnh",
    "description": "Khám chữa bệnh, bảo hiểm y tế, đơn thuốc và chăm sóc sức khỏe công sở.",
    "themeColor": "purple",
    "nodes": [
      {
        "id": "v_u11_n1",
        "topicId": "health",
        "unitIndex": 11,
        "nodeIndex": 0,
        "type": "comprehensive",
        "title": "Phòng khám & Bệnh viện",
        "subtitle": "Bác sĩ, lịch hẹn & xét nghiệm",
        "wordCount": 8,
        "xpReward": 20
      },
      {
        "id": "v_u11_n2",
        "topicId": "health",
        "unitIndex": 11,
        "nodeIndex": 1,
        "type": "comprehensive",
        "title": "Thuốc & Bảo hiểm Y tế",
        "subtitle": "Kê đơn & thanh toán viện phí",
        "wordCount": 8,
        "xpReward": 25
      },
      {
        "id": "v_u11_n3",
        "topicId": "health",
        "unitIndex": 11,
        "nodeIndex": 2,
        "type": "comprehensive",
        "title": "Luyện đọc phát âm",
        "subtitle": "Phát âm chuẩn từ vựng y tế (70+)",
        "wordCount": 5,
        "xpReward": 35
      },
      {
        "id": "v_u11_n4",
        "topicId": "health",
        "unitIndex": 11,
        "nodeIndex": 3,
        "type": "comprehensive",
        "title": "Kiểm tra Chốt Unit 11",
        "subtitle": "Thử thách tổng hợp",
        "wordCount": 10,
        "xpReward": 50
      }
    ]
  },
  {
    "id": "unit_12",
    "unitIndex": 12,
    "doorNumber": 36,
    "title": "Unit 12: Bất động sản & Nhà ở",
    "subtopic": "Hợp đồng thuê căn hộ",
    "description": "Hợp đồng thuê căn hộ, tiền đặt cọc, cải tạo không gian sống và cơ sở hạ tầng.",
    "themeColor": "pink",
    "nodes": [
      {
        "id": "v_u12_n1",
        "topicId": "housing",
        "unitIndex": 12,
        "nodeIndex": 0,
        "type": "comprehensive",
        "title": "Thuê nhà & Tiện ích",
        "subtitle": "Căn hộ, tiền đặt cọc & hợp đồng thuê",
        "wordCount": 8,
        "xpReward": 20
      },
      {
        "id": "v_u12_n2",
        "topicId": "housing",
        "unitIndex": 12,
        "nodeIndex": 1,
        "type": "comprehensive",
        "title": "Sửa chữa & Kiến trúc",
        "subtitle": "Hệ thống điện nước & cải tạo nhà",
        "wordCount": 8,
        "xpReward": 25
      },
      {
        "id": "v_u12_n3",
        "topicId": "housing",
        "unitIndex": 12,
        "nodeIndex": 2,
        "type": "comprehensive",
        "title": "Luyện đọc phát âm",
        "subtitle": "Phát âm chuẩn từ vựng nhà ở (70+)",
        "wordCount": 5,
        "xpReward": 35
      },
      {
        "id": "v_u12_n4",
        "topicId": "housing",
        "unitIndex": 12,
        "nodeIndex": 3,
        "type": "comprehensive",
        "title": "Kiểm tra Chốt Unit 12",
        "subtitle": "Thử thách tổng kết toàn lộ trình",
        "wordCount": 10,
        "xpReward": 50
      }
    ]
  }
];

export const VocabPathView: React.FC<VocabPathViewProps> = ({
  progress,
  onSelectNode,
  onFastPass,
  onFastPassNode
}) => {
  const [activeTooltipNodeId, setActiveTooltipNodeId] = useState<string | null>(null);
  const [jumpModalUnit, setJumpModalUnit] = useState<any | null>(null);
  const [copiedNodeId, setCopiedNodeId] = useState<string | null>(null);
  const { setSafeTimeout } = useSafeTimers();
  const activeNodeRef = useRef<HTMLDivElement | null>(null);

  const handleCopyNodeLink = (node: VocabLessonNode, unit: VocabUnitDef) => {
    if (typeof window === 'undefined') return;
    const url = buildVocabDeeplink(
      window.location.origin,
      node.id,
      unit.id,
      node.nodeIndex
    );
    copyTextToClipboard(url);
    setCopiedNodeId(node.id);
    setSafeTimeout(() => setCopiedNodeId(null), 2500);
  };

  // Auto-scroll to active lesson node
  const scrollToActiveNode = () => {
    if (activeNodeRef.current) {
      activeNodeRef.current.scrollIntoView({ behavior: 'smooth', block: 'center' });
    } else {
      window.scrollTo({ top: 300, behavior: 'smooth' });
    }
  };

  useEffect(() => {
    const timer = setTimeout(() => {
      scrollToActiveNode();
    }, 400);
    return () => clearTimeout(timer);
  }, []);

  // Close active tooltip when clicking outside or pressing Escape
  useEffect(() => {
    if (!activeTooltipNodeId) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setActiveTooltipNodeId(null);
      }
    };

    const handleClickOutside = (e: MouseEvent | TouchEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target) return;
      if (!target.closest('[role="dialog"]') && !target.closest('[data-vocab-node]')) {
        setActiveTooltipNodeId(null);
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('touchstart', handleClickOutside);

    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('touchstart', handleClickOutside);
    };
  }, [activeTooltipNodeId]);

  const themeClasses: Record<string, { headerBg: string; border: string; accent: string }> = {
    green: {
      headerBg: 'bg-gradient-to-r from-[#0F766E] to-[#115E59] border-[#134E4A] text-white shadow-sm',
      border: 'border-[#0F766E]',
      accent: 'bg-[#0F766E]'
    },
    blue: {
      headerBg: 'bg-gradient-to-r from-[#1E3A8A] to-[#312E81] border-[#172554] text-white shadow-sm',
      border: 'border-[#1E3A8A]',
      accent: 'bg-[#1E3A8A]'
    },
    purple: {
      headerBg: 'bg-gradient-to-r from-[#334155] to-[#1E3A5F] border-[#1E293B] text-white shadow-sm',
      border: 'border-[#334155]',
      accent: 'bg-[#334155]'
    },
    pink: {
      headerBg: 'bg-gradient-to-r from-[#2F5D50] to-[#3F6212] border-[#1F3F36] text-white shadow-sm',
      border: 'border-[#2F5D50]',
      accent: 'bg-[#2F5D50]'
    }
  };

  // Helper to determine node icon
  const getNodeIcon = (node: VocabLessonNode, isCompleted: boolean, isLocked: boolean) => {
    if (isCompleted) return <CheckCircle2 className="w-8 h-8 text-white drop-shadow-xs" />;
    if (isLocked) return <Lock className="w-6 h-6 text-slate-400" />;
    if (node.nodeIndex === 3) return <Trophy className="w-7 h-7 text-white" />;
    if (node.nodeIndex === 2) return <Headphones className="w-7 h-7 text-white" />;
    if (node.nodeIndex === 1) return <Star className="w-7 h-7 text-white fill-white" />;
    return <BookOpen className="w-7 h-7 text-white" />;
  };
  

  return (
    <div data-testid="vocab-path" className="w-full max-w-xl md:max-w-3xl lg:max-w-4xl mx-auto py-4 px-3 sm:px-4 select-none relative pb-32">
      <div className="flex items-center justify-between gap-2 mb-4 pb-2 border-b border-stone-200/70 dark:border-slate-800">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-stone-500 dark:text-slate-400">
          Lộ trình từng bước
        </span>
        <button
          type="button"
          data-testid="vocab-scroll-to-current"
          onClick={scrollToActiveNode}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#E7E5E4] dark:border-slate-700 bg-white dark:bg-[#131C31] hover:bg-[#F5F4F0] dark:hover:bg-slate-800 text-xs font-bold text-[#1E3A8A] dark:text-indigo-300 shadow-2xs transition-colors cursor-pointer shrink-0 whitespace-nowrap"
        >
          <ArrowDown className="w-3.5 h-3.5" />
          <span>Đi tới bài đang học</span>
        </button>
      </div>
      {VOCAB_UNITS.map((unit, uIdx) => {
        const theme = themeClasses[unit.themeColor] || themeClasses.green;

        return (
          <div key={unit.id} className="mb-14 relative">
            {/* Duolingo Section Header (Photos 1, 2, 3, 5) */}
            <div
              className={`rounded-xl p-4 sm:p-5 border-b-4 shadow-md flex items-center justify-between mb-8 sticky top-3 z-20 transition-all ${theme.headerBg}`}
            >
              <div>
                <div className="text-[11px] sm:text-xs font-black tracking-wider uppercase opacity-90">
                  PHẦN {unit.unitIndex}, CỬA {unit.doorNumber}
                </div>
                <h3 className="text-base sm:text-lg font-black tracking-tight mt-0.5 leading-snug">
                  {unit.title}
                </h3>
                <div className="text-xs font-medium opacity-90 mt-0.5">
                  {unit.subtopic}
                </div>
              </div>

              <button
                type="button"
                className="w-10 h-10 rounded-lg bg-white/20 hover:bg-white/30 backdrop-blur-xs flex items-center justify-center cursor-pointer transition-colors shrink-0"
                title="Sổ tay ghi chú & lý thuyết"
              >
                <BookOpen className="w-5 h-5 text-white" />
              </button>
            </div>

            {/* Winding Path Nodes */}
            <div className="flex flex-col items-center space-y-6 relative py-2">
              {unit.nodes.map((node, nIdx) => {
                const nodeProg = progress.nodes[node.id];
                const isCompleted = nodeProg?.status === 'completed';
                const isFirstOfAll = uIdx === 0 && nIdx === 0;
                const prevNodeId = nIdx > 0 ? unit.nodes[nIdx - 1].id : uIdx > 0 ? VOCAB_UNITS[uIdx - 1].nodes[VOCAB_UNITS[uIdx - 1].nodes.length - 1].id : null;
                const isUnlocked = isCompleted || isFirstOfAll || (prevNodeId ? progress.nodes[prevNodeId]?.status === 'completed' : false) || nodeProg?.status === 'unlocked';
                const isCurrent = isUnlocked && !isCompleted;

                // S-Curve Offsets (Center -> Right -> Far Right -> Center -> Left -> Far Left)
                const curveOffsets = [
                  'translate-x-0',
                  'translate-x-12 sm:translate-x-16',
                  'translate-x-20 sm:translate-x-24',
                  'translate-x-10 sm:translate-x-12',
                  'translate-x-0',
                  '-translate-x-10 sm:-translate-x-12',
                  '-translate-x-20 sm:-translate-x-24',
                  '-translate-x-12 sm:-translate-x-16'
                ];
                const offsetClass = curveOffsets[(uIdx * 4 + nIdx) % curveOffsets.length];

                return (
                  <div
                    key={node.id}
                    ref={isCurrent ? activeNodeRef : undefined}
                    className={`flex flex-col items-center relative ${offsetClass} ${activeTooltipNodeId === node.id ? 'z-30' : 'z-0'}`}
                  >
                    {/* 3D Duolingo Node Button */}
                    <button
                      type="button"
                      data-vocab-node={node.id}
                      onClick={(e) => {
                        e.stopPropagation();
                        setActiveTooltipNodeId((prev) => (prev === node.id ? null : node.id));
                      }}
                      className={`relative w-16 h-16 sm:w-20 sm:h-20 rounded-full flex flex-col items-center justify-center font-black transition-all shadow-xl cursor-pointer ${
                        isCompleted
                          ? 'bg-[#FFC800] border-b-6 border-[#E5A500] hover:scale-105 active:translate-y-1'
                          : isCurrent
                          ? 'bg-emerald-600 border-b-6 border-emerald-800 hover:scale-105 active:translate-y-1 ring-8 ring-emerald-500/25 animate-bounce-subtle'
                          : isUnlocked
                          ? 'bg-[#1E3A8A] border-b-6 border-[#172554] hover:scale-105'
                          : 'bg-[#E5E5E5] border-b-6 border-[#CECECE] cursor-pointer'
                      }`}
                    >
                      {getNodeIcon(node, isCompleted, !isUnlocked)}

                      

                      {/* Stars count under node */}
                      {isCompleted && (
                        <div className="absolute -bottom-2 flex items-center gap-0.5">
                          <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-500" />
                          <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-500" />
                          <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-500" />
                        </div>
                      )}
                    </button>

                    {/* Node Title & Subtitle Badge below 3D button */}
                    <div className="text-center mt-2 max-w-[170px] pointer-events-none select-none">
                      <div className="text-xs font-black text-slate-800 dark:text-slate-100 line-clamp-2 tracking-tight leading-snug">
                        {node.title}
                      </div>
                      <div className="text-[10px] text-slate-500 dark:text-slate-400 font-semibold line-clamp-2 leading-tight mt-0.5">
                        {node.subtitle} • {node.wordCount} từ
                      </div>
                    </div>

                    {/* Popover Tooltip Dialog (Desktop) / Bottom Sheet (Mobile) on Node Click */}
                    {activeTooltipNodeId === node.id && (
                      <>
                      <div
                        className="fixed inset-0 z-[65] bg-slate-950/40 backdrop-blur-xs sm:hidden"
                        onClick={(e) => {
                          e.stopPropagation();
                          setActiveTooltipNodeId(null);
                        }}
                        aria-hidden="true"
                      />
                      <div
                        role="dialog"
                        aria-label={node.title}
                        onClick={(e) => e.stopPropagation()}
                        className={`fixed inset-x-0 bottom-0 z-[70] rounded-t-xl p-5 pb-8 sm:inset-auto sm:absolute sm:bottom-full sm:mb-3 sm:z-[60] sm:p-4 sm:rounded-xl shadow-2xl w-full sm:w-64 sm:max-w-[calc(100vw-2rem)] text-center animate-in slide-in-from-bottom sm:zoom-in-95 duration-150 border-t-2 sm:border-2 ${
                          isUnlocked
                            ? 'bg-white dark:bg-[#131C31] text-slate-900 dark:text-slate-100 border-[#0F766E] dark:border-teal-500'
                            : 'bg-slate-800 text-white border-slate-700'
                        }`}
                      >
                        <div className="mx-auto mb-3 h-1 w-10 rounded-md bg-slate-300/80 dark:bg-slate-600 sm:hidden" aria-hidden="true" />
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setActiveTooltipNodeId(null);
                          }}
                          aria-label="Đóng thông tin bài học"
                          title="Đóng"
                          className={`absolute right-2 top-2 z-20 inline-flex h-9 w-9 items-center justify-center rounded-lg transition-colors cursor-pointer ${
                            isUnlocked
                              ? 'text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white'
                              : 'text-white/90 hover:bg-white/20 hover:text-white'
                          }`}
                        >
                          <X className="h-5 w-5 pointer-events-none" />
                        </button>
                        {isUnlocked ? (
                          <div className="space-y-2">
                            <div className="px-8 text-xs font-black tracking-wide uppercase text-[#0F766E] dark:text-teal-400">
                              {isCompleted ? 'Ôn tập lại' : 'Điểm học tập'}
                            </div>
                            <h4 className="px-8 text-sm font-black truncate text-slate-900 dark:text-white">{node.title}</h4>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">{node.subtitle} ({node.wordCount} từ)</div>
                            <div className="pt-1 flex items-center justify-center">
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleCopyNodeLink(node, unit);
                                }}
                                className="inline-flex items-center gap-1 text-[11px] font-bold text-[#1E3A8A] dark:text-indigo-300 hover:underline cursor-pointer"
                              >
                                {copiedNodeId === node.id ? (
                                  <>
                                    <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                                    <span className="text-emerald-600 dark:text-emerald-400">Đã chép link!</span>
                                  </>
                                ) : (
                                  <>
                                    <Share2 className="w-3.5 h-3.5" />
                                    <span>Sao chép link bài</span>
                                  </>
                                )}
                              </button>
                            </div>
                            <button
                              type="button"
                              onClick={() => {
                                setActiveTooltipNodeId(null);
                                onSelectNode(node);
                              }}
                              className="w-full py-2.5 rounded-lg bg-[#1E3A8A] hover:bg-[#172554] dark:bg-indigo-600 dark:hover:bg-indigo-500 text-white font-black text-xs uppercase tracking-wider shadow-md transition-transform active:scale-95 cursor-pointer mt-1 tabular-nums"
                            >
                              BẮT ĐẦU +{node.xpReward} XP
                            </button>
                            {onFastPassNode && !isCompleted && (
                              <button type="button" onClick={() => { setActiveTooltipNodeId(null); onFastPassNode(node); }} className="w-full py-2 rounded-lg border border-[#0F766E]/40 text-[#0F766E] dark:text-teal-300 text-[11px] font-black uppercase tracking-wide hover:bg-teal-50 dark:hover:bg-teal-950/40 cursor-pointer">
                                Học vượt ô này
                              </button>
                            )}
                          </div>
                        ) : (
                          <div className="space-y-2">
                            <h4 className="px-8 text-sm font-black">{node.title}</h4>
                            <p className="px-2 text-xs text-slate-300">
                              Hãy hoàn thành tất cả các cấp độ phía trên để mở khóa!
                            </p>
                            {onFastPassNode && (
                              <button type="button" onClick={() => { setActiveTooltipNodeId(null); onFastPassNode(node); }} className="w-full py-2 rounded-lg border border-emerald-400/60 text-emerald-300 text-[11px] font-black uppercase tracking-wide hover:bg-white/10">
                                Học vượt ô này
                              </button>
                            )}
                            <button
                              disabled
                              className="w-full py-2 rounded-lg bg-slate-700 text-slate-400 font-bold text-xs uppercase cursor-not-allowed"
                            >
                              KHÓA
                            </button>
                          </div>
                        )}
                        <div className={`hidden sm:block w-3 h-3 rotate-45 absolute -bottom-1.5 left-1/2 -translate-x-1/2 ${isUnlocked ? 'bg-white dark:bg-[#131C31] border-r-2 border-b-2 border-[#0F766E] dark:border-teal-500' : 'bg-slate-800 border-r-2 border-b-2 border-slate-700'}`} />
                      </div>
                      </>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Jump Ahead / Học vượt Banner at end of Section (Photos 4, 7, 8) */}
            <div className="mt-8 pt-6 border-t-2 border-dashed border-slate-300/80 flex flex-col items-center justify-center space-y-2 text-center">
              <div className="text-xs font-bold text-slate-500 uppercase tracking-wider">
                Kế tiếp: Phần {unit.unitIndex + 1}
              </div>
              <button
                type="button"
                onClick={() => setJumpModalUnit(unit)}
                className="px-4 sm:px-6 py-2.5 rounded-lg border-2 border-slate-300 bg-white hover:bg-slate-50 text-slate-700 font-black text-xs uppercase tracking-wider shadow-xs transition-transform active:scale-95 cursor-pointer flex items-center gap-2"
              >
                <FastForward className="w-4 h-4 text-emerald-600" />
                <span>HỌC VƯỢT?</span>
              </button>
            </div>
          </div>
        );
      })}


      {/* Modal Học Vượt (Jump Test Modal - Photo 6) */}
      {jumpModalUnit && (
        <div className="fixed inset-0 z-50 bg-slate-950/40 backdrop-blur-xs flex items-center justify-center p-4 animate-in fade-in duration-200">
          <div className="bg-white dark:bg-[#131F24] border border-slate-200 dark:border-slate-700 rounded-xl max-w-sm w-full p-6 text-center space-y-6 shadow-2xl text-slate-800 dark:text-white">
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setJumpModalUnit(null)}
                className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-white transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="w-20 h-20 rounded-md bg-emerald-50 dark:bg-emerald-500/20 text-emerald-600 dark:text-emerald-400 flex items-center justify-center mx-auto ring-8 ring-emerald-500/10">
              <Sparkles className="w-10 h-10 animate-bounce" />
            </div>

            <div className="space-y-2">
              <h3 className="text-xl font-black">
                Nhảy tới Phần {jumpModalUnit.unitIndex + 1} nhé!
              </h3>
              <p className="text-xs text-slate-600 dark:text-slate-300">
                Làm bài kiểm tra đánh giá để mở khóa ngay lập tức toàn bộ các bài của Phần {jumpModalUnit.unitIndex}.
              </p>
            </div>

            <div className="space-y-2 pt-2">
              <button
                type="button"
                onClick={() => {
                  onFastPass?.(jumpModalUnit.id, jumpModalUnit.unitIndex);
                  setJumpModalUnit(null);
                }}
                className="w-full py-3.5 rounded-lg bg-[#1CB0F6] hover:bg-[#1899D6] text-white font-black text-xs uppercase tracking-wider shadow-lg transition-transform active:scale-95 cursor-pointer"
              >
                BẮT ĐẦU BÀI KIỂM TRA
              </button>
              <button
                type="button"
                onClick={() => setJumpModalUnit(null)}
                className="w-full py-2.5 text-xs font-bold text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-white uppercase tracking-wider cursor-pointer"
              >
                KHÔNG, CẢM ƠN
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
