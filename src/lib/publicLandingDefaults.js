export const PUBLIC_CMS_SETTING_KEY = 'public_landing_cms_v1';
export const PUBLIC_CMS_MEDIA_PREFIX = 'cms_media_';

export const DEFAULT_PUBLIC_CONTENT = {
  global: {
    fanpageUrl: 'https://www.facebook.com/profile.php?id=61587560369032',
    clubEmail: 'nitekclub@gmail.com',
    contactPhoneHref: 'tel:+84387151672',
    contactPhoneLabel: '0387 151 672 — Hoàng Minh (Chủ nhiệm)',
    locationText: 'Phòng STEM — Trường THPT Nguyễn Huệ, TP. Huế',
  },
  joinModal: {
    title: 'Đăng ký tham gia CLB NITEK',
    subtitle: 'CLB Robotics & IoT · Trường THPT Nguyễn Huệ',
    description:
      'NITEK đón nhận học sinh yêu thích Robotics, lập trình vi điều khiển (ESP32/Arduino), in 3D và truyền thông công nghệ. Theo dõi lịch tuyển thành viên và nhắn tin trực tiếp qua Fanpage chính thức của\u00A0CLB.',
    primaryBtnLabel: 'Mở Fanpage Facebook NITEK',
  },
  navItems: [
    { id: 'nitek-pillars', label: 'Lĩnh vực' },
    { id: 'nitek-projects', label: 'Dự án' },
    { id: 'nitek-achievements', label: 'Thành tích' },
    { id: 'nitek-honorees', label: 'Vinh danh' },
    { id: 'nitek-gallery', label: 'Tư liệu ảnh' },
    { id: 'nitek-team', label: 'Tổ chức' },
    { id: 'nitek-certificates', label: 'Chứng nhận', isCert: true },
    { id: 'nitek-members', label: 'Thành viên', isMembers: true },
  ],
  hero: {
    title: 'CLB Robotics & IoT NITEK',
    slogan: '“Nơi những đam mê công nghệ được đánh thức”',
    place: 'Phòng STEM Innovation · Trường THPT Nguyễn Huệ, TP.\u00A0Huế',
    primaryCta: 'Đăng ký tham gia',
    secondaryCta: 'Khám phá dự án',
    fallbackSessionTitle: 'Sinh hoạt định kỳ tại Phòng STEM',
    fallbackSessionStatus: 'Sinh hoạt định kỳ',
    qrLinkLabel: 'Lấy mã QR điểm danh',
  },
  pillarsSection: {
    headingMain: 'Từ bản vẽ nguyên lý đến',
    headingAccent: 'phần cứng vận hành',
    lead: 'Môi trường thực nghiệm giúp học sinh rèn tư duy kỹ thuật, làm chủ phần cứng và giải quyết bài toán thực\u00A0tế.',
    items: [
      {
        id: 'pillar-robotics',
        title: 'Robotics',
        description:
          'Thiết kế cơ khí truyền động và lập trình điều khiển robot thi đấu tự\u00A0hành.',
        tags: ['VEX IQ Basebot 2.0', 'Cảm biến quang học', 'Thuật toán tự hành'],
      },
      {
        id: 'pillar-iot',
        title: 'IoT & Điện tử ứng dụng',
        description:
          'Phát triển mạch nhúng, kết nối cảm biến và tự động hóa không gian thông\u00A0minh.',
        tags: ['ESP32 & Arduino', 'Mạch cảm biến', 'Tự động hóa'],
      },
      {
        id: 'pillar-fab',
        title: 'Chế tạo số',
        description:
          'Mô hình hóa CAD, in 3D đa vật liệu và gia công chính xác hoàn thiện sản\u00A0phẩm.',
        tags: ['Thiết kế 3D CAD', 'In 3D đa màu', 'Laser & CNC'],
      },
    ],
  },
  projectsSection: {
    headingMain: 'Dự án thực nghiệm &',
    headingAccent: 'Hoạt động STEM',
    subtitle:
      'Những chương trình workshop, đề tài KHKT và sân chơi công nghệ tiêu biểu của CLB\u00A0NITEK.',
    facepassDiagramHeadLeft: 'Luồng xử lý nhận diện sinh trắc học',
    facepassDiagramHeadRight: 'Thời gian thực < 200 ms',
    facepassStages: [
      {
        id: 'stage-yunet',
        title: 'YuNet Face Detector',
        role: 'Phát hiện khuôn mặt',
        sub: 'Định vị tọa độ khuôn mặt và 5 điểm mốc quang học theo thời gian thực.',
        isCore: false,
      },
      {
        id: 'stage-sface',
        title: 'SFace 128-D Engine',
        role: 'Đối sánh đặc trưng',
        sub: 'Trích xuất vector sinh trắc học 128 chiều và khớp danh tính dưới 200 ms.',
        isCore: true,
      },
      {
        id: 'stage-antispoof',
        title: 'Multi-Tier Anti-Spoof',
        role: 'Chống giả mạo & Điểm danh',
        sub: 'Phân tích phổ tần số 2D FFT Moiré và hồng ngoại chặn ảnh in, màn hình điện thoại.',
        isCore: false,
      },
    ],
    items: [
      {
        id: 'workshop-stem',
        mediaSlot: 'cms_media_project_workshop-stem',
        context: 'Workshop STEM · Phòng STEM THPT Nguyễn Huệ',
        title: 'Workshop STEM "Mở Khóa Tiềm Năng 2026"',
        description:
          'Chuỗi hoạt động trải nghiệm phòng STEM tại THPT Nguyễn Huệ, hướng dẫn học sinh lập trình robot VEX IQ tự hành và trực tiếp khắc laser trên\u00A0gỗ.',
        imageAlt: 'Buổi hướng dẫn lập trình VEXcode IQ trong Workshop STEM tại THPT Nguyễn Huệ',
        isFacepassShowcase: false,
        specs: [
          { key: 'Nền tảng', value: 'VEX IQ + Laser Cutter' },
          { key: 'Địa điểm', value: 'Phòng STEM · THPT Nguyễn Huệ' },
          { key: 'Trọng tâm', value: 'Thực hành chế tạo & điều khiển' },
        ],
      },
      {
        id: 'facepass-system',
        mediaSlot: '',
        context: 'Thị giác máy tính & Sinh trắc học · Phòng STEM & Lớp học',
        title: 'Hệ thống điểm danh nhận diện khuôn mặt Facepass',
        description:
          'Giải pháp điểm danh tự động thời gian thực do CLB NITEK phát triển, kết hợp phát hiện khuôn mặt YuNet, đối sánh đặc trưng SFace 128 chiều và kiểm tra chống giả mạo đa tầng (ảnh in, màn hình điện thoại) trên thiết bị biên reTerminal DM và nền tảng\u00A0web.',
        imageAlt: 'Hệ thống điểm danh nhận diện khuôn mặt Facepass',
        isFacepassShowcase: true,
        specs: [
          { key: 'Nhận diện', value: 'YuNet + SFace 128-D (< 200 ms)' },
          { key: 'Chống giả mạo', value: 'Phổ 2D FFT Moiré & Hồng ngoại NIR' },
          { key: 'Triển khai', value: 'reTerminal DM · Web & Kiosk Điểm danh' },
        ],
      },
      {
        id: 'stem-playground',
        mediaSlot: 'cms_media_project_stem-playground',
        context: 'Sân chơi công nghệ · THPT Nguyễn Huệ',
        title: 'Sân chơi công nghệ & Workshop giáo dục STEM',
        description:
          'Tổ chức những buổi workshop về giáo dục STEM ở trường THPT Nguyễn Huệ, mang đến không gian trải nghiệm thực tế để học sinh trực tiếp lắp ráp robot, lập trình và khám phá khoa học kỹ\u00A0thuật.',
        imageAlt: 'Hoạt động sân chơi công nghệ và workshop giáo dục STEM tại trường THPT Nguyễn Huệ',
        isFacepassShowcase: false,
        specs: [
          { key: 'Hoạt động', value: 'Workshop giáo dục STEM' },
          { key: 'Địa điểm', value: 'Trường THPT Nguyễn Huệ' },
        ],
      },
    ],
  },
  achievementsSection: {
    headingMain: 'Dấu ấn đấu trường Robotics &',
    headingAccent: 'Học thuật 2026–2027',
    subtitle:
      'Thành tích nổi bật của đội tuyển Robotics và các thành viên NITEK được ghi nhận trên Fanpage chính thức của\u00A0CLB.',
    items: [
      {
        id: 'ach-hue-2026',
        mediaSlot: 'cms_media_achievement_0',
        imageAlt:
          'Hai đội NITEK PRIME và NITEK ULTIMATE vào Vòng Chung kết Cuộc thi Sáng tạo Robotics TP. Huế 2026',
        title: 'Hai đội tuyển NITEK tiến vào Vòng Chung kết Robotics Thành phố Huế',
        description:
          'Vượt qua vòng tranh tài kịch tính với chủ đề “New Era — Kỷ nguyên vươn mình” do Thành Đoàn Huế và Trường ĐH Khoa học — ĐH Huế tổ chức, hai đại diện CLB NITEK giành vé bước vào Vòng Chung kết (12–13/12/2026).',
        badges: ['R3_001 · NITEK PRIME', 'R3_002 · NITEK ULTIMATE'],
      },
    ],
  },
  honoreesSection: {
    headingMain: 'Vinh danh',
    headingAccent: 'Gương mặt tiêu biểu',
    subtitle:
      'Tôn vinh những thành viên có đóng góp xuất sắc trong nghiên cứu kỹ thuật, thi đấu Robotics và hoạt động phong trào của CLB\u00A0NITEK.',
    emptyText:
      'Chuyên mục cập nhật poster vinh danh các cá nhân tiêu biểu theo từng đợt hoạt động của CLB\u00A0NITEK.',
  },
  gallerySection: {
    headingMain: 'Tư liệu thực tế tại',
    headingAccent: 'Phòng STEM & Workshop',
    subtitle:
      'Khoảnh khắc giảng dạy, lắp ráp và thi đấu lưu lại từ Fanpage chính thức CLB Robotics & IoT NITEK. Bấm vào từng khung hình để xem chú thích chi\u00A0tiết.',
    fanpageLinkLabel: 'Xem toàn bộ trên Fanpage NITEK',
    items: [
      {
        id: 'workshop-cert',
        mediaSlot: 'cms_media_gallery_workshop-cert',
        context: 'Workshop STEM · THPT Nguyễn Huệ',
        title: 'Trao chứng nhận hoàn thành Workshop giáo dục STEM tại THPT Nguyễn Huệ',
        caption:
          'Khoảnh khắc học sinh THPT Nguyễn Huệ nhận chứng nhận trải nghiệm sau buổi thực hành Robotics & IoT cùng đội ngũ NITEK.',
        alt: 'Học sinh THPT Nguyễn Huệ nhận chứng nhận hoàn thành Workshop STEM cùng CLB NITEK',
      },
      {
        id: 'mo-khoa-tiem-nang',
        mediaSlot: 'cms_media_gallery_mo-khoa-tiem-nang',
        context: 'Mở Khóa Tiềm Năng · Phòng STEM',
        title: 'Chuỗi hoạt động trải nghiệm STEM "Mở Khóa Tiềm Năng"',
        caption:
          'Học sinh THPT Nguyễn Huệ làm việc nhóm và thực hành trên laptop trong chuỗi hoạt động Mở Khóa Tiềm Năng tại Phòng STEM.',
        alt: 'Học sinh tham gia chuỗi hoạt động Mở Khóa Tiềm Năng tại Phòng STEM THPT Nguyễn Huệ',
      },
      {
        id: 'vex-closeup',
        mediaSlot: 'cms_media_gallery_vex-closeup',
        context: 'Robotics · Sân thực nghiệm VEX IQ',
        title: 'Cận cảnh Robot VEX IQ vận hành trên sân thực nghiệm',
        caption:
          'Thử nghiệm kết cấu tay gắp, bánh đa hướng và thuật toán điều khiển tự hành trên sân đấu chuẩn VEX IQ.',
        alt: 'Cận cảnh robot VEX IQ với bánh đa hướng và tay gắp trên sân đấu',
      },
      {
        id: 'mentor-coding',
        mediaSlot: 'cms_media_gallery_mentor-coding',
        context: 'Mentoring · Thành viên Gen I',
        title: 'Mentor NITEK hướng dẫn lập trình và thiết kế trực tiếp',
        caption:
          'Thành viên NITEK GEN I đồng hành 1-1 cùng học sinh xây dựng chương trình điều khiển robot.',
        alt: 'Mentor NITEK GEN I hướng dẫn học sinh lập trình trên laptop',
      },
      {
        id: 'kit-assembly',
        mediaSlot: 'cms_media_gallery_kit-assembly',
        context: 'Chế tạo · Cơ khí truyền động',
        title: 'Thực hành lắp ráp cơ khí theo mô hình hướng dẫn 3D',
        caption:
          'Học sinh tự tay phân loại linh kiện, lắp đặt truyền động và hoàn thiện khung robot VEX IQ.',
        alt: 'Học sinh thực hành lắp ráp robot từ bộ kit VEX IQ cùng mentor NITEK',
      },
      {
        id: 'stem-team',
        mediaSlot: 'cms_media_gallery_stem-team',
        context: 'Không gian Lab · THPT Nguyễn Huệ',
        title: 'Không gian Phòng STEM Innovation — THPT Nguyễn Huệ',
        caption:
          'Tập thể CLB Robotics & IoT NITEK cùng học sinh nhà trường trong các hoạt động gắn kết cộng đồng STEM.',
        alt: 'Tập thể học sinh THPT Nguyễn Huệ tại Phòng STEM Innovation Petrovietnam',
      },
    ],
  },
  teamSection: {
    headingMain: 'Ban Cố vấn, Ban Chủ nhiệm &',
    headingAccent: 'Cơ cấu tổ chức',
    subtitle:
      'Định hướng bởi thầy cô Ban Cố vấn, dẫn dắt bởi Ban Chủ nhiệm nhiệm kỳ 2025–2026 và vận hành qua 3 ban chuyên\u00A0trách.',
    advisory: {
      mediaSlot: 'cms_media_advisory_poster',
      posterAlt: 'Ban Cố vấn CLB Robotics & IoT NITEK — Thầy Trần Thiện Lân và Cô Hoàng Thanh Đạm',
      title: 'Ban Cố vấn chuyên môn',
      description:
        'Với năng lực chuyên môn vững vàng và sự nhiệt huyết, các thầy cô là điểm tựa định hướng giúp NITEK phát triển đúng hướng và bền\u00A0vững.',
      lightboxCaption:
        'Thầy Trần Thiện Lân & Cô Hoàng Thanh Đạm — Ban Cố vấn CLB Robotics & IoT NITEK.',
      members: [
        {
          id: 'adv-tran-thien-lan',
          name: 'Thầy Trần Thiện Lân',
          role: 'Cố vấn CLB',
          detail: 'Định hướng chuyên môn & phát triển CLB NITEK',
        },
        {
          id: 'adv-hoang-thanh-dam',
          name: 'Cô Hoàng Thanh Đạm',
          role: 'Cố vấn CLB',
          detail: 'Đồng hành, cố vấn hoạt động & phong trào STEM',
        },
      ],
    },
    executiveHeading: 'Ban Chủ nhiệm nhiệm kỳ 2025–2026',
    executiveSub: 'Bốn gương mặt nòng cốt điều phối hoạt động và kỹ thuật CLB',
    executiveMembers: [
      {
        id: 'ho-le-hoang-minh',
        mediaSlot: 'cms_media_exec_ho-le-hoang-minh',
        name: 'Hồ Lê Hoàng Minh',
        role: 'Chủ nhiệm',
        isPresident: true,
        term: 'Nhiệm kỳ 2025–2026',
        detail: 'Điều phối chung CLB · Lớp 12/5',
        alt: 'Chủ nhiệm CLB NITEK nhiệm kỳ 2025-2026 — Hồ Lê Hoàng Minh',
      },
      {
        id: 'huynh-quoc-huy',
        mediaSlot: 'cms_media_exec_huynh-quoc-huy',
        name: 'Huỳnh Quốc Huy',
        role: 'Phó Chủ nhiệm',
        isPresident: false,
        term: 'Nhiệm kỳ 2025–2026',
        detail: 'Trưởng ban Truyền thông',
        alt: 'Phó Chủ nhiệm CLB NITEK nhiệm kỳ 2025-2026 — Huỳnh Quốc Huy',
      },
      {
        id: 'phan-cong-hoang',
        mediaSlot: 'cms_media_exec_phan-cong-hoang',
        name: 'Phan Công Hoàng',
        role: 'Phó Chủ nhiệm',
        isPresident: false,
        term: 'Nhiệm kỳ 2025–2026',
        detail: 'Trưởng ban Chuyên môn',
        alt: 'Phó Chủ nhiệm CLB NITEK nhiệm kỳ 2025-2026 — Phan Công Hoàng',
      },
      {
        id: 'phung-hoang-nhu-quynh',
        mediaSlot: 'cms_media_exec_phung-hoang-nhu-quynh',
        name: 'Phùng Hoàng Như Quỳnh',
        role: 'Phó Chủ nhiệm',
        isPresident: false,
        term: 'Nhiệm kỳ 2025–2026',
        detail: 'Trưởng tiểu ban Nội dung',
        alt: 'Phó Chủ nhiệm CLB NITEK nhiệm kỳ 2025-2026 — Phùng Hoàng Như Quỳnh',
      },
    ],
    departmentsHeading: 'Ba ban chuyên trách',
    departmentsSub: 'Nghiên cứu kỹ thuật, hậu cần thiết bị và truyền thông',
    departments: [
      {
        code: 'DEPT-01',
        name: 'Ban Chuyên môn',
        lead: 'Hoàng',
        summary: 'Nghiên cứu kỹ thuật, lập trình Robotics & phát triển hệ thống IoT',
        groups: [
          {
            id: 'grp-cm-1',
            label: 'Thành viên chuyên môn',
            lead: '',
            members: 'Tuấn Anh · Hoàng Minh · Nhật Minh',
          },
        ],
      },
      {
        code: 'DEPT-02',
        name: 'Ban Hậu cần',
        lead: 'Kiệt',
        summary: 'Điều phối tổ chức, chuẩn bị thiết bị vật tư & vận hành sự kiện',
        groups: [
          {
            id: 'grp-hc-1',
            label: 'Thành viên hậu cần',
            lead: '',
            members: 'Thiên · Nhân · Duyên · Chi',
          },
        ],
      },
      {
        code: 'DEPT-03',
        name: 'Ban Truyền thông',
        lead: 'Quốc Huy',
        summary: 'Xây dựng hình ảnh, sáng tạo nội dung, quay chụp & thiết kế ấn phẩm',
        groups: [
          { id: 'grp-tt-1', label: 'Tiểu ban Nội dung', lead: 'Quỳnh', members: 'Châu' },
          { id: 'grp-tt-2', label: 'Tiểu ban Hình ảnh', lead: 'An', members: 'Khôi' },
          { id: 'grp-tt-3', label: 'Tiểu ban Thiết kế', lead: 'Thắng', members: 'Khôi' },
          { id: 'grp-tt-4', label: 'Phối hợp chung', lead: '', members: 'Bảo · Nam Huy' },
        ],
      },
    ],
  },
  certificatesSection: {
    headingMain: 'Tra cứu & Xác thực',
    headingAccent: 'Chứng nhận Điện tử',
    descriptionPrefix:
      'Nhập mã chứng nhận hoặc họ và tên người nhận để đối chiếu trực tiếp với',
    sampleBtnLabel: 'Thử mã mẫu:',
    sampleCode: 'N26-UTP1-5EEG',
    inputPlaceholder: 'Nhập mã chứng nhận (VD: N26-UTP1-5EEG) hoặc họ tên...',
    submitBtnLabel: 'Xác thực ngay',
  },
  membersSection: {
    headingMain: 'Danh sách thành viên &',
    headingAccent: 'Lịch sinh hoạt CLB',
    subtitle:
      'Thành viên CLB tra cứu điểm chuyên cần, gửi đơn xin báo vắng và lấy mã QR điểm danh cá\u00A0nhân.',
    emptySessionTitle: 'Chưa có lịch sinh hoạt được lên trước',
    searchPlaceholder: 'Tìm thành viên theo tên, lớp...',
    absenceBtnLabel: 'Báo Vắng Sinh Hoạt',
  },
  footer: {
    logoSlot: 'cms_media_footer_logo',
    brandTitle: 'NITEK Robotics & IoT Club',
    slogan: 'Nơi những đam mê công nghệ được đánh thức',
    col2Title: 'Cổng tiện ích số',
    certLinkLabel: 'Tra cứu chứng nhận (NITEK Certificates)',
    memberLinkLabel: 'Danh sách thành viên & Lấy mã QR',
    eventLinkLabel: 'Cổng sự kiện & Check-in',
    col3Title: 'Liên kết và Ban Chủ nhiệm',
    fanpageLabel: 'Fanpage Facebook NITEK',
  },
};

function cloneDeep(obj) {
  return JSON.parse(JSON.stringify(obj));
}

function isPlainObject(val) {
  return Boolean(val && typeof val === 'object' && !Array.isArray(val));
}

export function mergePublicContent(raw) {
  const base = cloneDeep(DEFAULT_PUBLIC_CONTENT);
  if (!raw) return base;

  let parsed = raw;
  if (typeof raw === 'string') {
    try {
      parsed = JSON.parse(raw);
    } catch {
      return base;
    }
  }
  if (!isPlainObject(parsed)) return base;

  if (isPlainObject(parsed.global)) {
    base.global = { ...base.global, ...parsed.global };
  }
  if (isPlainObject(parsed.joinModal)) {
    base.joinModal = { ...base.joinModal, ...parsed.joinModal };
  }
  if (Array.isArray(parsed.navItems) && parsed.navItems.length > 0) {
    base.navItems = base.navItems.map((defItem) => {
      const override = parsed.navItems.find((item) => item && item.id === defItem.id);
      return override ? { ...defItem, label: String(override.label || defItem.label) } : defItem;
    });
  }
  if (isPlainObject(parsed.hero)) {
    base.hero = { ...base.hero, ...parsed.hero };
  }
  if (isPlainObject(parsed.pillarsSection)) {
    base.pillarsSection = {
      ...base.pillarsSection,
      ...parsed.pillarsSection,
      items: Array.isArray(parsed.pillarsSection.items)
        ? parsed.pillarsSection.items
        : base.pillarsSection.items,
    };
  }
  if (isPlainObject(parsed.projectsSection)) {
    base.projectsSection = {
      ...base.projectsSection,
      ...parsed.projectsSection,
      facepassStages: Array.isArray(parsed.projectsSection.facepassStages)
        ? parsed.projectsSection.facepassStages
        : base.projectsSection.facepassStages,
      items: Array.isArray(parsed.projectsSection.items)
        ? parsed.projectsSection.items
        : base.projectsSection.items,
    };
  }
  if (isPlainObject(parsed.achievementsSection)) {
    base.achievementsSection = {
      ...base.achievementsSection,
      ...parsed.achievementsSection,
      items: Array.isArray(parsed.achievementsSection.items)
        ? parsed.achievementsSection.items
        : base.achievementsSection.items,
    };
  }
  if (isPlainObject(parsed.honoreesSection)) {
    base.honoreesSection = { ...base.honoreesSection, ...parsed.honoreesSection };
  }
  if (isPlainObject(parsed.gallerySection)) {
    base.gallerySection = {
      ...base.gallerySection,
      ...parsed.gallerySection,
      items: Array.isArray(parsed.gallerySection.items)
        ? parsed.gallerySection.items
        : base.gallerySection.items,
    };
  }
  if (isPlainObject(parsed.teamSection)) {
    const savedAdvisory = isPlainObject(parsed.teamSection.advisory)
      ? {
          ...base.teamSection.advisory,
          ...parsed.teamSection.advisory,
          members: Array.isArray(parsed.teamSection.advisory.members)
            ? parsed.teamSection.advisory.members
            : base.teamSection.advisory.members,
        }
      : base.teamSection.advisory;
    base.teamSection = {
      ...base.teamSection,
      ...parsed.teamSection,
      advisory: savedAdvisory,
      executiveMembers: Array.isArray(parsed.teamSection.executiveMembers)
        ? parsed.teamSection.executiveMembers
        : base.teamSection.executiveMembers,
      departments: Array.isArray(parsed.teamSection.departments)
        ? parsed.teamSection.departments
        : base.teamSection.departments,
    };
  }
  if (isPlainObject(parsed.certificatesSection)) {
    base.certificatesSection = { ...base.certificatesSection, ...parsed.certificatesSection };
  }
  if (isPlainObject(parsed.membersSection)) {
    base.membersSection = { ...base.membersSection, ...parsed.membersSection };
  }
  if (isPlainObject(parsed.footer)) {
    base.footer = { ...base.footer, ...parsed.footer };
  }

  return base;
}

export function resolveCmsMedia(slotKey, mediaMap = {}, fallbackAssetMap = {}, customSrc = '') {
  if (slotKey && mediaMap && typeof mediaMap[slotKey] === 'string' && mediaMap[slotKey].trim()) {
    return mediaMap[slotKey].trim();
  }
  if (typeof customSrc === 'string' && customSrc.trim()) {
    return customSrc.trim();
  }
  if (slotKey && fallbackAssetMap && fallbackAssetMap[slotKey]) {
    return fallbackAssetMap[slotKey];
  }
  return '';
}

export function makeMediaSlotKey(prefix) {
  const cleanPrefix = String(prefix || 'item')
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '_')
    .slice(0, 24);
  const rand = Math.random().toString(36).slice(2, 8);
  return `${PUBLIC_CMS_MEDIA_PREFIX}${cleanPrefix}_${Date.now().toString(36)}_${rand}`;
}
