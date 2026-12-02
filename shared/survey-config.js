/*
 * NỘI DUNG KHẢO SÁT "TÍNH TRƯỚC KHI TING"
 * File này dùng chung cho cả giao diện (trình duyệt) và máy chủ (Node.js).
 * Muốn sửa câu chữ, phương án, phản hồi hay lời nhận xét kết quả: sửa tại đây.
 * LƯU Ý: không đổi giá trị `v` (mã lưu trong dữ liệu) sau khi đã thu thập phản hồi.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.SURVEY = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const LIKERT7 = [
    'Hoàn toàn không đồng ý', 'Không đồng ý', 'Hơi không đồng ý', 'Trung lập',
    'Hơi đồng ý', 'Đồng ý', 'Hoàn toàn đồng ý'
  ];
  const LIKERT7_INT = LIKERT7.slice();
  LIKERT7_INT[3] = 'Bình thường';

  const CHANNELS = [
    { v: 'facebook', key: 'Facebook', l: 'Facebook' },
    { v: 'tiktok', key: 'TikTok', l: 'TikTok' },
    { v: 'threads', key: 'Threads', l: 'Threads' },
    { v: 'event', key: 'Event', l: 'Sự kiện trực tiếp' },
    { v: 'friends', key: 'Friends', l: 'Bạn bè/người quen chia sẻ' },
    { v: 'other', key: 'Other', l: 'Kênh khác' },
    { v: 'dontremember', key: 'DontRemember', l: 'Không nhớ rõ' }
  ];

  const CONTENT = [
    { v: 'film', key: 'Animation_Film', l: 'Animation Film - Phim hoạt hình' },
    { v: 'ost', key: 'OST', l: 'OST “Tính Tịch Tình Ting”' },
    { v: 'post', key: 'Fanpage_Post', l: 'Bài đăng hình ảnh/bài viết trên Fanpage' },
    { v: 'video', key: 'Short_Video', l: 'Video ngắn/nội dung truyền thông trên mạng xã hội' },
    { v: 'event', key: 'Event_Content', l: 'Nội dung truyền thông tại sự kiện trực tiếp' },
    { v: 'other', key: 'Other', l: 'Nội dung khác' },
    { v: 'dontremember', key: 'DontRemember', l: 'Không nhớ rõ' }
  ];

  const YES_NO_UNSURE = [
    { v: 'yes', l: 'Đã từng' },
    { v: 'no', l: 'Chưa từng' },
    { v: 'unsure', l: 'Không chắc/Không nhớ' }
  ];

  const scale = (labels) => labels.map((l, i) => ({ v: i + 1, l }));

  /* ---------- 4 tình huống Decision Check ---------- */
  const ROUNDS = [
    {
      key: 'need', code: 'NEED', num: '01', exportName: 'Need',
      title: 'THÍCH LÀ MUA HAY CẦN MỚI MUA?',
      context: 'Bạn đang có một chiếc tai nghe vẫn sử dụng tốt. Tuy nhiên, khi lướt mạng xã hội, bạn nhìn thấy một mẫu tai nghe mới với thiết kế rất đẹp, đang được giảm giá 30%.',
      question: 'Nếu sử dụng BNPL để mua món đồ này, bạn sẽ làm gì?',
      options: [
        { v: 'A', l: 'Mua ngay vì đang giảm giá, bỏ lỡ thì tiếc.' },
        { v: 'B', l: 'Xem xét liệu mình có thực sự cần thay tai nghe mới hay không trước khi quyết định.' },
        { v: 'C', l: 'Thấy thích thì cứ lưu lại, khi nào có tiền sẽ tính sau.' }
      ],
      best: 'B',
      feedback: {
        A: 'Giảm giá dễ khiến mình muốn chốt ngay. Nhưng món đồ chỉ thật sự đáng tiền khi mình cần đến nó.',
        B: 'Dừng lại một nhịp để hỏi “mình có cần không?” chính là điều đầu tiên cần TÍNH.',
        C: 'Lưu lại để tính sau cũng là một cách trì hoãn, nhưng câu hỏi “mình có cần không?” vẫn đang chờ bạn trả lời.'
      },
      card: 'Mình có thực sự cần món đồ này không?'
    },
    {
      key: 'total_cost', code: 'TOTAL COST', num: '02', exportName: 'Total_Cost',
      title: '200K/KỲ - NGHE CÓ VẺ NHẸ NHÀNG?',
      context: 'Bạn quyết định tìm hiểu thêm về chiếc tai nghe. Tại bước thanh toán, ứng dụng BNPL hiển thị mức trả góp 200.000đ/kỳ trong 3 kỳ.',
      question: 'Trước khi xác nhận giao dịch, bạn sẽ làm gì?',
      options: [
        { v: 'A', l: 'Thấy mỗi kỳ chỉ 200.000đ nên quyết định mua ngay.' },
        { v: 'B', l: 'Kiểm tra tổng số tiền phải thanh toán và các khoản phí phát sinh (nếu có).' },
        { v: 'C', l: 'Chỉ quan tâm đến số tiền phải trả ở kỳ đầu tiên.' }
      ],
      best: 'B',
      feedback: {
        A: '200K/kỳ nghe nhẹ, nhưng 3 kỳ cộng lại cùng các khoản phí (nếu có) mới là con số mình thực sự phải trả.',
        B: 'Nhìn vào tổng số tiền và phí phát sinh giúp bạn biết món đồ thực sự “đắt” bao nhiêu.',
        C: 'Kỳ đầu chỉ là một phần. Những kỳ sau vẫn đang chờ phía trước.'
      },
      card: 'Cuối cùng mình phải trả bao nhiêu?'
    },
    {
      key: 'affordability', code: 'AFFORDABILITY', num: '03', exportName: 'Affordability',
      title: 'MUA ĐƯỢC NGAY, NHƯNG TRẢ CÓ NỔI?',
      context: 'Bạn có thu nhập 5.000.000đ/tháng. Ngoài khoản thanh toán BNPL sắp tới, bạn còn các chi phí sinh hoạt như ăn uống, đi lại, học tập và những khoản chi tiêu cá nhân khác.',
      question: 'Bạn sẽ làm gì trước khi quyết định sử dụng BNPL?',
      options: [
        { v: 'A', l: 'Mua vì nghĩ rằng 200.000đ/kỳ không phải khoản quá lớn.' },
        { v: 'B', l: 'Đối chiếu khoản thanh toán với thu nhập và các khoản chi tiêu hiện tại để xác định mình có đủ khả năng chi trả không.' },
        { v: 'C', l: 'Mua trước, đến hạn thanh toán sẽ tìm cách xoay sở.' }
      ],
      best: 'B',
      feedback: {
        A: 'Một khoản nhỏ cộng thêm tiền ăn uống, đi lại, học tập… có thể không còn nhỏ nữa.',
        B: 'Đặt khoản trả góp cạnh thu nhập và chi tiêu giúp bạn thấy rõ mình có trả nổi hay không.',
        C: '“Tới đâu hay tới đó” dễ biến quyết định của hôm nay thành áp lực của ngày mai.'
      },
      card: 'Mình có đủ khả năng chi trả không?'
    },
    {
      key: 'repayment', code: 'REPAYMENT OBLIGATIONS', num: '04', exportName: 'Repayment',
      title: 'TING XONG RỒI, CÓ NHỚ NGÀY TRẢ?',
      context: 'Bạn đã hoàn tất đơn hàng bằng BNPL. Tuy nhiên, tháng tới bạn có một chuyến đi và khá nhiều khoản cần thanh toán.',
      question: 'Bạn sẽ làm gì để chủ động quản lý khoản thanh toán BNPL?',
      options: [
        { v: 'A', l: 'Cứ mua, đến hạn ứng dụng sẽ nhắc.' },
        { v: 'B', l: 'Kiểm tra lịch thanh toán, thời hạn và các nghĩa vụ liên quan để chủ động sắp xếp.' },
        { v: 'C', l: 'Chỉ quan tâm đến việc đơn hàng được giao khi nào.' }
      ],
      best: 'B',
      feedback: {
        A: 'Lời nhắc giúp bạn nhớ ngày trả, nhưng không giúp bạn chuẩn bị đủ tiền khi tháng tới có nhiều khoản chi.',
        B: 'Nắm rõ lịch thanh toán và các nghĩa vụ đi kèm giúp bạn chủ động sắp xếp tài chính.',
        C: 'Đơn hàng về tay rồi, nhưng các kỳ thanh toán vẫn còn ở phía trước.'
      },
      card: 'Mình phải thanh toán những gì và khi nào?'
    }
  ];

  /* ---------- Kết quả theo điểm (0-4) ----------
   * Thay `comment` bằng lời nhận xét chính thức trong tài liệu nội dung chi tiết nếu có.
   */
  const RESULTS = {
    4: { title: 'BẠN ĐÃ TÍNH ĐỦ 4 ĐIỀU!', comment: 'Bạn đã cân nhắc đầy đủ nhu cầu, tổng chi phí, khả năng chi trả và nghĩa vụ thanh toán. Hãy giữ thói quen “tính rồi mới TING” này cho mọi lần mua sắm nhé!' },
    3: { title: 'CHỈ CÒN MỘT ĐIỀU CẦN TÍNH!', comment: 'Bạn đã tính khá kỹ rồi! Chỉ còn một yếu tố cần để ý thêm. Xem thẻ được đánh dấu bên dưới để lần sau tính trọn vẹn hơn nhé.' },
    2: { title: 'ĐÃ TÍNH, NHƯNG CHƯA ĐỦ!', comment: 'Bạn đã bắt đầu cân nhắc, nhưng vẫn còn hai yếu tố có thể khiến khoản trả sau trở thành áp lực. Thử xem lại các thẻ được đánh dấu bên dưới nhé.' },
    1: { title: 'CÒN KHÁ NHIỀU ĐIỀU CẦN TÍNH!', comment: 'Bạn mới cân nhắc được một yếu tố. Trước lần TING tiếp theo, hãy dừng lại và nghĩ thêm về các yếu tố được đánh dấu bên dưới.' },
    0: { title: 'KHOAN TING, MÌNH TÍNH LẠI NHÉ!', comment: 'Nút thanh toán chỉ cần một chạm, nhưng các khoản trả sau có thể kéo dài nhiều kỳ. Lần tới, hãy dành chút thời gian tính 4 điều dưới đây trước khi TING nhé!' }
  };

  const EVAL_ITEMS = [
    'Nội dung chiến dịch gần gũi với trải nghiệm và mối quan tâm của Gen Z.',
    'Hình ảnh và cách thể hiện của chiến dịch thu hút sự chú ý của tôi.',
    'Nội dung chiến dịch dễ hiểu và dễ tiếp nhận.',
    'Cách truyền tải thông điệp tạo được sự khác biệt và khiến tôi ghi nhớ.',
    'Chiến dịch truyền tải vấn đề một cách gần gũi, không tạo cảm giác áp đặt.',
    'Nội dung chiến dịch khiến tôi suy nghĩ nhiều hơn về quyết định mua sắm bằng BNPL.'
  ];

  const INT_ITEMS = [
    { key: 'int1', code: 'INT1', l: 'Trong những lần mua sắm tiếp theo, tôi có ý định cân nhắc kỹ trước khi quyết định chi tiêu bằng BNPL.' },
    { key: 'int2', code: 'INT2', l: 'Trong những lần sử dụng BNPL tiếp theo, tôi có ý định kiểm tra tổng chi phí, khả năng chi trả và nghĩa vụ thanh toán trước khi quyết định mua.' },
    { key: 'int3', code: 'INT3', l: 'Trong tương lai, tôi có ý định chủ động cân nhắc các yếu tố liên quan trước khi quyết định chi tiêu bằng BNPL.' }
  ];

  /* ---------- Định nghĩa toàn bộ trường dữ liệu ---------- */
  const fields = {
    consent: { type: 'bool', required: true },
    age: {
      type: 'single', required: true, label: 'Bạn thuộc nhóm tuổi nào?',
      options: [{ v: 'under18', l: 'Dưới 18 tuổi' }, { v: '18-24', l: '18-24 tuổi' }, { v: 'over24', l: 'Trên 24 tuổi' }]
    },
    location: {
      type: 'single', required: true, label: 'Bạn hiện đang sinh sống, học tập hoặc làm việc tại TP.HCM không?',
      options: [{ v: 'yes', l: 'Có' }, { v: 'no', l: 'Không' }]
    },
    bnpl: {
      type: 'single', required: true, label: 'Bạn đã từng sử dụng hình thức Mua trước - Trả sau (BNPL) chưa?',
      options: [{ v: 'yes', l: 'Đã từng/Đang sử dụng' }, { v: 'no', l: 'Chưa từng sử dụng' }]
    },
    q1: { type: 'text', label: 'Trong khoảng 2-3 tháng gần đây, bạn có nhớ đã từng bắt gặp chiến dịch truyền thông nào liên quan đến việc sử dụng BNPL không? Nếu có, hãy ghi tên hoặc mô tả những gì bạn nhớ.' },
    q2: { type: 'single', required: true, label: 'Trước khi tham gia khảo sát, bạn đã từng nhìn thấy hoặc nghe đến chiến dịch Con Nhà “Lính”, Tính Rồi Mua chưa?', options: YES_NO_UNSURE },
    q3: { type: 'multi', required: true, aware: true, label: 'Bạn đã biết đến hoặc tiếp cận chiến dịch thông qua những kênh nào?', hint: 'Có thể chọn nhiều phương án.', options: CHANNELS, exclusive: ['dontremember'] },
    q4: { type: 'single', required: true, aware: true, label: 'Kênh nào giúp bạn biết đến chiến dịch lần đầu tiên?', options: CHANNELS },
    q5: { type: 'multi', required: true, aware: true, label: 'Bạn đã từng xem hoặc nghe những nội dung nào thuộc chiến dịch?', hint: 'Có thể chọn nhiều phương án.', options: CONTENT, exclusive: ['dontremember'] },
    q6: { type: 'single', required: true, aware: true, label: 'Nội dung nào để lại ấn tượng hoặc khiến bạn ghi nhớ nhiều nhất?', options: CONTENT.concat([{ v: 'none', key: 'None', l: 'Không có nội dung nào đặc biệt ấn tượng' }]) },
    q7: { type: 'single', numeric: true, required: true, aware: true, label: 'Bạn đánh giá mức độ yêu thích tổng thể đối với chiến dịch như thế nào?', options: scale(['Hoàn toàn không yêu thích', 'Không yêu thích', 'Bình thường', 'Yêu thích', 'Rất yêu thích']) },
    q8: { type: 'grid', required: true, aware: true, label: 'Bạn đánh giá mức độ đồng ý với những nhận định sau:', items: EVAL_ITEMS, options: scale(LIKERT7) },
    q9: { type: 'text', aware: true, label: 'Điều gì ở chiến dịch khiến bạn ấn tượng hoặc ghi nhớ nhất?' },
    q10: { type: 'text', aware: true, label: 'Bạn có nhớ thông điệp hoặc câu tagline chính của chiến dịch không? Nếu có, hãy ghi lại theo trí nhớ của bạn.' },
    q11: { type: 'single', required: true, aware: true, label: 'Bạn đã từng nhìn thấy hoặc nghe đến thông điệp “Sau tiếng TING, bạn đã TÍNH gì chưa” chưa?', options: YES_NO_UNSURE },
    q12: {
      type: 'single', required: true, aware: true, best: 'B',
      label: 'Theo bạn, chiến dịch Con Nhà “Lính”, Tính Rồi Mua muốn truyền tải thông điệp nào sau đây?',
      options: [
        { v: 'A', l: 'Khuyến khích người trẻ hạn chế hoàn toàn việc sử dụng BNPL trong mua sắm.' },
        { v: 'B', l: 'Hãy cân nhắc nhu cầu, tổng chi phí phải trả, nghĩa vụ thanh toán phát sinh và khả năng thanh toán của bản thân trước khi mua để không biến một quyết định của hôm nay thành áp lực chi trả cho ngày mai.' },
        { v: 'C', l: 'BNPL là giải pháp giúp người trẻ có thể mua sắm nhiều hơn mà không cần quan tâm đến khả năng tài chính hiện tại.' },
        { v: 'D', l: 'Chỉ cần quan tâm đến số tiền phải thanh toán ở kỳ đầu tiên khi sử dụng BNPL.' }
      ]
    },
    q13: {
      type: 'single', numeric: true, required: true, aware: true,
      label: 'Sau khi tiếp cận chiến dịch, bạn nhận thấy thông điệp về việc cân nhắc trước khi sử dụng BNPL có ý nghĩa như thế nào đối với bản thân?',
      // Mã 5 = Rất có ý nghĩa ... 1 = Hoàn toàn không có ý nghĩa
      options: [{ v: 5, l: 'Rất có ý nghĩa' }, { v: 4, l: 'Có ý nghĩa' }, { v: 3, l: 'Bình thường' }, { v: 2, l: 'Ít có ý nghĩa' }, { v: 1, l: 'Hoàn toàn không có ý nghĩa' }]
    },
    feedback: { type: 'text', label: 'Bạn có góp ý hoặc đề xuất nào để chiến dịch có thể truyền tải thông điệp hiệu quả hơn đến Gen Z không?' }
  };
  ROUNDS.forEach((r) => { fields[r.key] = { type: 'single', required: true, options: r.options, label: r.question }; });
  INT_ITEMS.forEach((it) => { fields[it.key] = { type: 'single', numeric: true, required: true, options: scale(LIKERT7_INT), label: it.l }; });

  return {
    TEXT_MAX: 2000,
    fields,
    ROUNDS,
    RESULTS,
    EVAL_ITEMS,
    INT_ITEMS,
    CHANNELS,
    CONTENT,
    LIKERT7,
    LIKERT7_INT,
    POSITIVE_INTENTION_MIN: 5, // INT_Score >= 5 (Hơi đồng ý trở lên) được tính là ý định tích cực
    texts: {
      title: 'TÍNH TRƯỚC KHI TING',
      tagline: 'Trước khi TING, bạn đã TÍNH chưa?',
      intro: [
        'Mua trước, trả sau giúp bạn linh hoạt hơn trong chi tiêu, nhưng trước khi quyết định mua, bạn đã thực sự cân nhắc những gì?',
        'Hãy dành khoảng 7-10 phút để tham gia hành trình Tính Trước Khi Ting và thử xem bạn sẽ đưa ra lựa chọn như thế nào nhé!'
      ],
      privacy: 'Thông tin bạn cung cấp được sử dụng cho mục đích khảo sát và đánh giá hiệu quả chiến dịch ‘Con Nhà “Lính”, Tính Rồi Mua’. Khảo sát không yêu cầu cung cấp thông tin nhận dạng cá nhân. Dữ liệu sẽ được tổng hợp và phân tích phục vụ mục đích nghiên cứu của dự án.',
      consent: 'Tôi đã đọc và đồng ý tham gia khảo sát.',
      ineligibleTitle: 'Cảm ơn bạn đã quan tâm!',
      ineligible: 'Khảo sát này dành cho bạn trẻ từ 18-24 tuổi, đang sinh sống, học tập hoặc làm việc tại TP.HCM và đã từng hoặc đang sử dụng BNPL. Rất tiếc bạn chưa thuộc nhóm đối tượng của khảo sát lần này. Chúc bạn luôn chi tiêu thông thái!',
      dcTitle: 'MỘT CÚ TING - BỐN ĐIỀU CẦN TÍNH!',
      dcIntro: [
        'Tưởng tượng bạn đang đứng trước một quyết định mua sắm bằng BNPL. Một món đồ yêu thích đang giảm giá, ứng dụng hiển thị khoản thanh toán mỗi kỳ khá nhẹ nhàng và chỉ cần vài thao tác là có thể sở hữu ngay.',
        'Nhưng trước khi bấm nút thanh toán, bạn sẽ lựa chọn như thế nào?',
        'Hãy thử xử lý 4 tình huống dưới đây!'
      ],
      intTitle: 'NẾU CÓ MỘT LẦN MUA SẮM TIẾP THEO...',
      intIntro: [
        'Sau những tình huống vừa rồi, hãy thử nghĩ đến những lần mua sắm tiếp theo của bạn.',
        'Khi sử dụng BNPL trong tương lai, bạn có ý định cân nhắc những điều gì trước khi quyết định?'
      ],
      scoreNote: 'Điểm Decision Check phản ánh lựa chọn của bạn trong tình huống giả định, không phải đánh giá hành vi thực tế.',
      closing: 'Hãy cân nhắc nhu cầu, tổng chi phí phải trả, nghĩa vụ thanh toán phát sinh và khả năng thanh toán của bản thân trước khi mua để không biến một quyết định của hôm nay thành áp lực chi trả cho ngày mai.',
      slogan: 'TÍNH TỊCH TÌNH TING - MUA GÌ CŨNG TÍNH!',
      doneTitle: 'Cảm ơn bạn đã tham gia!',
      done: 'Câu trả lời của bạn đã được ghi nhận. Lần tới trước khi TING, nhớ TÍNH đủ 4 điều nhé!'
    }
  };
});
