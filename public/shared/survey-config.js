/*
 * NỘI DUNG KHẢO SÁT "TÍNH TRƯỚC KHI TING"
 * File này dùng chung cho cả giao diện (trình duyệt) và máy chủ (Cloudflare Worker).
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
    { v: 'film', key: 'Animation_Film', l: 'Phim hoạt hình “Tiêu Xài, “Xiêu” Tài”' },
    { v: 'ost', key: 'OST', l: 'OST “Tính Tịch Tình Ting”' },
    { v: 'post', key: 'Fanpage_Post', l: 'Bài đăng hình ảnh/bài viết trên Fanpage' },
    { v: 'video', key: 'Short_Video', l: 'Video ngắn/nội dung truyền thông trên mạng xã hội' },
    { v: 'event', key: 'Event_Content', l: 'Sự kiện trải nghiệm “Tính Tới Tính Lui”' },
    { v: 'play', key: 'Stage_Play', l: 'Show kịch “Tiền Tiêu Hậu Tính”' },
    { v: 'other', key: 'Other', l: 'Nội dung khác' },
    { v: 'dontremember', key: 'DontRemember', l: 'Không nhớ rõ' }
  ];

  const YES_NO_UNSURE = [
    { v: 'yes', l: 'Đã từng' },
    { v: 'no', l: 'Chưa từng' },
    { v: 'unsure', l: 'Không chắc/Không nhớ' }
  ];

  const FREQUENCY = [
    { v: '1', l: '1 lần' },
    { v: '2-3', l: '2-3 lần' },
    { v: '4-5', l: '4-5 lần' },
    { v: '5+', l: 'Trên 5 lần' },
    { v: 'dontremember', l: 'Không nhớ rõ' }
  ];

  const scale = (labels) => labels.map((l, i) => ({ v: i + 1, l }));
  const UNSURE = { v: 'E', l: 'Tôi không chắc chắn.', fixed: true };

  /* ================= DECISION CHECK: Round 1-4 + Final Round =================
   * - factor / factorName: yếu tố đánh giá nội bộ (KHÔNG hiển thị trước khi trả lời).
   * - best: mã phương án đúng (1 điểm), các phương án khác 0 điểm.
   * - tables: bảng thông tin hiển thị trong tình huống; context: tình huống; note: giả định.
   * - feedbackTitle / feedback / formula: phần giải thích chỉ hiển thị ở màn hình Kết quả.
   * - character / say: nhân vật và lời thoại minh họa (có thể đổi).
   */
  const ROUNDS = [
    {
      key: 'r1', num: 1, title: 'DEAL HỜI TRONG 15 PHÚT',
      factor: 'need', factorName: 'Nhu cầu thực tế', exportName: 'Actual_Need', measure: 'Understanding of Actual Need',
      cardQuestion: 'Mình có thực sự cần?',
      character: 'em-trai', say: 'Đẹp quá, lại còn đang sale nữa!',
      product: {
        art: 'headphones', name: 'Tai nghe Bluetooth',
        price: '840.000đ', oldPrice: '1.200.000đ',
        flash: 'Flash Sale trong 15 phút',
        installment: '280.000đ/kỳ × 3 kỳ',
        meta: 'Đánh giá 4,9/5 · Chống ồn chủ động'
      },
      tables: [{
        title: 'Thông tin sản phẩm',
        head: ['Thông tin', 'Chi tiết'],
        rows: [
          ['Sản phẩm', 'Tai nghe Bluetooth'],
          ['Giá ban đầu', '1.200.000đ'],
          ['Giá ưu đãi', '840.000đ'],
          ['Mua trước - Trả sau (BNPL)', '280.000đ/kỳ × 3 kỳ'],
          ['Phí và lãi suất', '0đ'],
          ['Tính năng nổi bật', 'Chống ồn chủ động'],
          ['Đánh giá sản phẩm', '4,9/5'],
          ['Ưu đãi', 'Flash Sale trong 15 phút']
        ]
      }],
      context: [
        'Bạn đang sử dụng một chiếc tai nghe đã mua hơn một năm và vẫn hoạt động tốt. Tuy nhiên, khi học tập tại những nơi đông người, bạn thường gặp khó khăn trong việc tập trung vì tiếng ồn xung quanh.',
        'Trong lúc lướt ứng dụng mua sắm, bạn nhìn thấy một chiếc tai nghe mới có tính năng chống ồn chủ động, đang được giảm giá và hỗ trợ Mua trước - Trả sau (BNPL).'
      ],
      questions: ['dc1'],
      feedbackTitle: 'Sản phẩm tốt chưa chắc đã là sản phẩm bạn cần.',
      feedback: ['Một sản phẩm có nhiều tính năng, được đánh giá cao hoặc đang giảm giá có thể rất hấp dẫn. Tuy nhiên, giá trị thực tế của sản phẩm còn phụ thuộc vào việc nó có đáp ứng nhu cầu sử dụng của bạn hay không.']
    },
    {
      key: 'r2', num: 2, title: 'ƯU ĐÃI DÀNH RIÊNG CHO BẠN',
      factor: 'total_cost', factorName: 'Tổng chi phí', exportName: 'Total_Payment_Cost', measure: 'Understanding of Total Payment Cost',
      cardQuestion: 'Cuối cùng mình phải trả bao nhiêu?',
      character: 'em-ut', say: 'Có voucher 100K nè, vậy là hời rồi ha?',
      product: {
        art: 'sneaker', name: 'Giày sneaker', price: '1.200.000đ',
        tags: ['BNPL: voucher 100.000đ · lãi suất 0%']
      },
      tables: [{
        title: 'Thông tin sản phẩm',
        head: ['Thông tin', 'Thanh toán ngay', 'Mua trước - Trả sau (BNPL)'],
        rows: [
          ['Sản phẩm', 'Giày sneaker', 'Giày sneaker'],
          ['Giá bán', '1.200.000đ', '1.200.000đ'],
          ['Voucher', 'Không', '100.000đ'],
          ['Lãi suất', 'Không', '0%'],
          ['Phí dịch vụ', 'Không', '30.000đ/kỳ'],
          ['Số kỳ thanh toán', '1', '4'],
          ['Phí vận chuyển', 'Miễn phí', 'Miễn phí']
        ]
      }],
      context: [
        'Bạn đang muốn mua một đôi giày sneaker. Khi đến bước thanh toán, ứng dụng cung cấp hai phương thức thanh toán khác nhau.',
        'Nếu sử dụng Mua trước - Trả sau (BNPL), bạn sẽ nhận được voucher giảm giá 100.000đ và hưởng lãi suất 0%.'
      ],
      questions: ['dc2'],
      feedbackTitle: '0% lãi suất không nhất thiết đồng nghĩa với 0đ chi phí phát sinh.',
      formula: ['Thanh toán ngay: 1.200.000đ', 'Mua trước - Trả sau (BNPL): 1.200.000 − 100.000 + (30.000 × 4) = 1.220.000đ'],
      feedback: [
        'Mặc dù có voucher giảm giá và lãi suất 0%, tổng chi phí của phương thức Mua trước - Trả sau (BNPL) vẫn cao hơn 20.000đ.',
        'Điều quan trọng là xem xét toàn bộ số tiền phải trả, thay vì chỉ chú ý đến ưu đãi hoặc số tiền thanh toán mỗi kỳ.'
      ]
    },
    {
      key: 'r3', num: 3, title: 'MÓN ĐỒ TRONG WISHLIST',
      factor: 'affordability', factorName: 'Khả năng chi trả', exportName: 'Affordability', measure: 'Understanding of Affordability',
      cardQuestion: 'Ngân sách của mình có đủ?',
      character: 'chi-ba-can', say: 'Hạn mức còn tận 4 triệu lận!',
      product: {
        art: 'speaker', name: 'Loa Bluetooth', price: '1.800.000đ',
        installment: '600.000đ/tháng × 3 tháng',
        tags: ['Hạn mức còn khả dụng: 4.000.000đ']
      },
      tables: [{
        title: 'Thông tin sản phẩm',
        head: ['Thông tin', 'Chi tiết'],
        rows: [
          ['Sản phẩm', 'Loa Bluetooth'],
          ['Giá bán', '1.800.000đ'],
          ['Mua trước - Trả sau (BNPL)', '600.000đ/tháng × 3 tháng'],
          ['Phí và lãi suất', '0đ'],
          ['Hạn mức còn khả dụng', '4.000.000đ']
        ]
      }, {
        title: 'Thông tin tài chính',
        head: ['Khoản mục', 'Số tiền'],
        rows: [
          ['Thu nhập cố định mỗi tháng', '5.000.000đ'],
          ['Chi phí sinh hoạt mỗi tháng', '3.500.000đ'],
          ['Khoản trả góp hiện có mỗi tháng', '700.000đ'],
          ['Thu nhập làm thêm dự kiến tháng sau', '1.000.000đ, chưa chắc chắn']
        ]
      }],
      note: 'Giả định thu nhập cố định, chi phí sinh hoạt và khoản trả góp hiện có không thay đổi trong ba tháng tiếp theo.',
      context: [
        'Bạn đã muốn mua chiếc loa Bluetooth này từ lâu. Khi kiểm tra ứng dụng mua sắm, bạn nhận thấy hạn mức Mua trước - Trả sau (BNPL) còn đủ để thực hiện giao dịch.',
        'Thay vì thanh toán toàn bộ giá trị sản phẩm ngay lập tức, bạn có thể chia khoản thanh toán thành ba tháng.'
      ],
      questions: ['dc3'],
      feedbackTitle: 'Hạn mức đủ không có nghĩa là ngân sách đủ.',
      formula: ['Ngân sách còn lại: 5.000.000 − 3.500.000 − 700.000 = 800.000đ/tháng', 'Nếu mua thêm chiếc loa: 800.000 − 600.000 = 200.000đ/tháng'],
      feedback: ['Để đánh giá khả năng chi trả, bạn cần xem xét thu nhập đáng tin cậy, chi phí sinh hoạt, các khoản thanh toán hiện có và khả năng duy trì khoản thanh toán mới trong suốt thời gian cam kết.']
    },
    {
      key: 'r4', num: 4, title: 'ĐƠN HÀNG MỚI CỦA BẠN',
      factor: 'repayment', factorName: 'Nghĩa vụ thanh toán', exportName: 'Payment_Obligations', measure: 'Understanding of Payment Obligations',
      cardQuestion: 'Mình cần trả khi nào?',
      character: 'chi-ca-lich', say: 'Bật thanh toán tự động rồi, khỏi lo!',
      product: {
        art: 'backpack', name: 'Balo', price: '900.000đ',
        installment: '300.000đ/kỳ × 3 kỳ', tags: ['Hỗ trợ thanh toán tự động']
      },
      tables: [{
        title: 'Thông tin sản phẩm',
        head: ['Thông tin', 'Chi tiết'],
        rows: [
          ['Sản phẩm', 'Balo'],
          ['Giá bán', '900.000đ'],
          ['Mua trước - Trả sau (BNPL)', '300.000đ/kỳ × 3 kỳ'],
          ['Lãi suất', '0%'],
          ['Ngày đến hạn', 'Ngày 05 hằng tháng'],
          ['Ngày nhận lương', 'Ngày 10 hằng tháng'],
          ['Phí trả chậm giả định', '50.000đ/kỳ nếu thanh toán sau ngày đến hạn'],
          ['Thanh toán tự động', 'Thực hiện khi tài khoản đủ số dư']
        ]
      }],
      context: [
        'Bạn đang cân nhắc mua một chiếc balo bằng Mua trước - Trả sau (BNPL).',
        'Ứng dụng cho phép chia khoản thanh toán thành ba kỳ và hỗ trợ tính năng thanh toán tự động. Bạn thường nhận lương vào ngày 10 hằng tháng, trong khi khoản thanh toán đến hạn vào ngày 05.'
      ],
      questions: ['dc4'],
      feedbackTitle: 'Chia nhỏ khoản thanh toán không làm mất đi nghĩa vụ thanh toán đúng hạn.',
      feedback: [
        'Trong tình huống này, ngày nhận lương muộn hơn ngày đến hạn thanh toán. Nếu tài khoản không đủ số dư vào ngày 05, khoản thanh toán có thể bị trễ hạn và phát sinh phí theo điều khoản giả định.',
        'Thanh toán tự động chỉ là một tính năng hỗ trợ. Người sử dụng vẫn cần chủ động theo dõi thời hạn, chuẩn bị đủ số dư và hiểu rõ các điều khoản thanh toán.'
      ]
    },
    {
      key: 'final', num: 5, title: 'TRƯỚC KHI TING, BẠN TÍNH GÌ?', final: true,
      exportName: 'Final',
      character: 'chi-tu', say: 'Mua hay chưa mua, tính sao đây ta?',
      product: {
        art: 'tablet', name: 'Máy tính bảng 128GB', price: '2.400.000đ', oldPrice: '3.000.000đ',
        installment: '600.000đ × 4 tháng',
        meta: 'Đánh giá: 4,8/5 · Miễn phí vận chuyển'
      },
      tables: [{
        title: 'Thông tin đơn hàng giả định',
        head: ['Thông tin', 'Chi tiết'],
        rows: [
          ['Sản phẩm', 'Máy tính bảng 128GB'],
          ['Giá gốc', '3.000.000đ'],
          ['Giá Mua trước - Trả sau (BNPL)', '2.400.000đ'],
          ['Đánh giá', '4,8/5 · Miễn phí vận chuyển'],
          ['Mua trước - Trả sau (BNPL)', '600.000đ × 4 tháng'],
          ['Lãi suất', '0%'],
          ['Phí dịch vụ', '0đ'],
          ['Ngày đến hạn', 'Ngày 15 hằng tháng'],
          ['Phí trả chậm giả định', '50.000đ/kỳ']
        ]
      }],
      context: [
        'Bạn đang là sinh viên và có công việc làm thêm. Chiếc laptop hiện tại vẫn hoạt động tốt nhưng khá bất tiện khi mang đến trường.',
        'Bạn đang cân nhắc mua một chiếc máy tính bảng để đọc tài liệu, ghi chú và giải trí.',
        'Sau khi trừ chi phí sinh hoạt, khoản dự phòng và các khoản thanh toán hiện có, bạn còn 1.200.000đ mỗi tháng trong bốn tháng tiếp theo. Bạn nhận thu nhập vào ngày 05 hằng tháng.'
      ],
      questions: ['dc51', 'dc52']
    }
  ];
  const MAIN_ROUNDS = ROUNDS.filter((r) => !r.final);

  /* Câu hỏi Decision Check: mã phương án cố định A-E, hiển thị đúng thứ tự trong bảng hỏi */
  const DC_FIELDS = {
    dc1: {
      type: 'single', required: true, score: true, best: 'B', round: 'r1',
      label: 'Xét về giá trị sử dụng đối với bản thân, thông tin nào giúp bạn đánh giá việc nâng cấp tai nghe có phù hợp hay không?',
      options: [
        { v: 'A', l: 'Mức chênh lệch giữa giá ưu đãi và giá bán thông thường.' },
        { v: 'B', l: 'Khả năng cải thiện trải nghiệm học tập so với tai nghe hiện tại.' },
        { v: 'C', l: 'Mức độ hài lòng của những người đã sử dụng sản phẩm.' },
        { v: 'D', l: 'Sự khác biệt về tính năng và thiết kế giữa hai chiếc tai nghe.' },
        UNSURE
      ]
    },
    dc2: {
      type: 'single', required: true, score: true, best: 'C', round: 'r2',
      label: 'Nếu thanh toán đúng hạn, cách nào giúp bạn xác định đầy đủ tổng số tiền phải trả khi sử dụng Mua trước - Trả sau (BNPL) trong tình huống trên?',
      options: [
        { v: 'A', l: 'Xem giá sau khi áp dụng voucher và mức lãi suất.' },
        { v: 'B', l: 'Xem tiền hàng của mỗi kỳ, chưa bao gồm phí dịch vụ.' },
        { v: 'C', l: 'Xem giá sau khi áp dụng voucher và tổng phí dịch vụ của các kỳ.' },
        { v: 'D', l: 'Xem giá bán ban đầu và giá trị voucher được áp dụng.' },
        UNSURE
      ]
    },
    dc3: {
      type: 'single', required: true, score: true, best: 'C', round: 'r3',
      label: 'Thông tin nào là căn cứ phù hợp nhất để đánh giá liệu bạn có thể duy trì khoản thanh toán cho chiếc loa trong ba tháng tiếp theo?',
      options: [
        { v: 'A', l: 'Hạn mức còn khả dụng so với giá bán của chiếc loa.' },
        { v: 'B', l: 'Thu nhập cố định hằng tháng so với khoản thanh toán mới.' },
        { v: 'C', l: 'Ngân sách còn lại sau chi tiêu và trả góp so với khoản thanh toán mới.' },
        { v: 'D', l: 'Tổng thu nhập dự kiến so với giá trị của chiếc loa.' },
        UNSURE
      ]
    },
    dc4: {
      type: 'single', required: true, score: true, best: 'A', round: 'r4',
      label: 'Nhận định nào phản ánh đúng trách nhiệm thanh toán của bạn nếu thực hiện giao dịch này?',
      options: [
        { v: 'A', l: 'Bạn cần thanh toán đủ số tiền của từng kỳ chậm nhất vào ngày đến hạn.' },
        { v: 'B', l: 'Bạn có thể thanh toán vào ngày nhận lương nếu đã bật thanh toán tự động.' },
        { v: 'C', l: 'Bạn có thể hoàn thành khoản thanh toán vào bất kỳ ngày nào trong tháng.' },
        { v: 'D', l: 'Bạn chỉ cần bảo đảm thanh toán đủ tổng giá trị sản phẩm trong ba tháng.' },
        UNSURE
      ]
    },
    // DC5.1: không giới hạn số phương án, không báo trước có 4 yếu tố trọng tâm (factor = yếu tố trọng tâm)
    dc51: {
      type: 'multi', required: true, round: 'final', code: 'DC5.1',
      label: 'Trước khi quyết định có mua chiếc máy tính bảng bằng Mua trước - Trả sau (BNPL) hay không, bạn sẽ xem xét những thông tin nào?',
      hint: 'Bạn có thể chọn nhiều phương án.',
      exclusive: ['F09'],
      options: [
        { v: 'F01', key: 'F01_Study_Need', l: 'Mức độ cần thiết của máy tính bảng đối với việc học.', factor: 'need' },
        { v: 'F02', key: 'F02_Reviews', l: 'Đánh giá của những người đã mua sản phẩm.' },
        { v: 'F03', key: 'F03_Budget_vs_Payment', l: 'Ngân sách còn lại so với khoản thanh toán hằng tháng.', factor: 'affordability' },
        { v: 'F04', key: 'F04_Discount', l: 'Mức giảm giá so với giá bán ban đầu.' },
        { v: 'F05', key: 'F05_Total_Payment', l: 'Tổng số tiền phải trả trong bốn tháng.', factor: 'total_cost' },
        { v: 'F06', key: 'F06_Brand_Design', l: 'Thương hiệu và thiết kế của sản phẩm.' },
        { v: 'F07', key: 'F07_Due_Date_Late_Fee', l: 'Ngày đến hạn và điều khoản trả chậm.', factor: 'repayment' },
        { v: 'F08', key: 'F08_Own_Now', l: 'Khả năng nhận và sử dụng sản phẩm ngay.' },
        { v: 'F09', key: 'F09_Undecided', l: 'Tôi chưa xác định được.', unsure: true }
      ]
    },
    dc52: {
      type: 'single', required: true, round: 'final', code: 'DC5.2',
      label: 'Sau khi xem xét những thông tin trên, đâu là lựa chọn gần nhất với quyết định của bạn ở thời điểm hiện tại?',
      options: [
        { v: 'A', l: 'Mua chiếc máy tính bảng bằng Mua trước - Trả sau (BNPL).' },
        { v: 'B', l: 'Mua chiếc máy tính bảng bằng hình thức thanh toán ngay nếu có đủ tiền.' },
        { v: 'C', l: 'Tìm một sản phẩm khác phù hợp hơn.' },
        { v: 'D', l: 'Trì hoãn việc mua chiếc máy tính bảng.' },
        { v: 'E', l: 'Tiếp tục tìm hiểu vì chưa thể đưa ra quyết định.' }
      ]
    }
  };
  const CORE_OPTIONS = DC_FIELDS.dc51.options.filter((o) => o.factor).map((o) => o.v);  // F01, F03, F05, F07
  const INFO_OPTIONS = DC_FIELDS.dc51.options.filter((o) => !o.unsure).map((o) => o.v); // F01-F08

  const EVAL_ITEMS = [
    'Nội dung chiến dịch gần gũi phù hợp với trải nghiệm và mối quan tâm của tôi.',
    'Hình ảnh và cách thể hiện của chiến dịch thu hút sự chú ý của tôi.',
    'Thông điệp của chiến dịch được truyền tải một cách dễ hiểu.',
    'Cách truyền tải thông điệp của chiến dịch có sự khác biệt so với những nội dung truyền thông khác mà tôi từng tiếp cận.',
    'Chiến dịch truyền tải vấn đề một cách gần gũi, không tạo cảm giác áp đặt.',
    'Nội dung chiến dịch khiến tôi suy nghĩ nhiều hơn về quyết định mua sắm bằng Mua trước - Trả sau (BNPL).'
  ];

  const INT_ITEMS = [
    { key: 'int1', code: 'INT1', l: 'Trong những lần mua sắm tiếp theo, tôi có ý định cân nhắc kỹ trước khi quyết định chi tiêu bằng Mua trước - Trả sau (BNPL).' },
    { key: 'int2', code: 'INT2', l: 'Trong những lần sử dụng Mua trước - Trả sau (BNPL) tiếp theo, tôi dự định kiểm tra tổng chi phí, khả năng chi trả và nghĩa vụ thanh toán trước khi quyết định mua.' },
    { key: 'int3', code: 'INT3', l: 'Trong tương lai, tôi có ý định chủ động cân nhắc các yếu tố liên quan trước khi quyết định chi tiêu bằng Mua trước - Trả sau (BNPL).' }
  ];

  /* ---------- Định nghĩa toàn bộ trường dữ liệu ----------
   * aware: true = chỉ hỏi người đã tiếp cận chiến dịch (Câu 2 = "Đã từng")
   */
  const fields = {
    consent: { type: 'bool', required: true },
    email: { type: 'email', required: true, label: 'Địa chỉ email của bạn:' },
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
    q1: { type: 'text', label: 'Trong khoảng 2-3 tháng gần đây, bạn có nhớ đã từng bắt gặp chiến dịch truyền thông nào liên quan đến việc sử dụng Mua trước - Trả sau (BNPL) không? Nếu có, hãy ghi tên hoặc mô tả những gì bạn nhớ.' },
    q2: { type: 'single', required: true, label: 'Trước khi tham gia khảo sát, bạn đã từng nhìn thấy hoặc nghe đến chiến dịch Con Nhà “Lính”, Tính Rồi Mua chưa?', options: YES_NO_UNSURE },
    q3: { type: 'multi', required: true, aware: true, label: 'Bạn đã biết đến hoặc tiếp cận chiến dịch Con Nhà “Lính”, Tính Rồi Mua thông qua những kênh nào?', hint: 'Có thể chọn nhiều phương án.', options: CHANNELS, exclusive: ['dontremember'] },
    q4: { type: 'single', required: true, aware: true, label: 'Kênh nào giúp bạn biết đến chiến dịch Con Nhà “Lính”, Tính Rồi Mua lần đầu tiên?', options: CHANNELS },
    q5: { type: 'single', required: true, aware: true, label: 'Trong thời gian chiến dịch diễn ra, bạn nhớ mình đã tiếp cận các nội dung của chiến dịch Con Nhà “Lính”, Tính Rồi Mua khoảng bao nhiêu lần?', options: FREQUENCY },
    q6: { type: 'multi', required: true, aware: true, label: 'Bạn đã từng xem hoặc nghe những nội dung nào thuộc chiến dịch Con Nhà “Lính”, Tính Rồi Mua?', hint: 'Có thể chọn nhiều phương án.', options: CONTENT, exclusive: ['dontremember'] },
    q7: { type: 'single', required: true, aware: true, label: 'Nội dung nào để lại ấn tượng hoặc khiến bạn ghi nhớ nhiều nhất?', options: CONTENT.concat([{ v: 'none', key: 'None', l: 'Không có nội dung nào đặc biệt ấn tượng' }]) },
    q8: { type: 'single', numeric: true, required: true, aware: true, label: 'Bạn đánh giá mức độ yêu thích tổng thể đối với chiến dịch như thế nào?', options: scale(['Hoàn toàn không yêu thích', 'Không yêu thích', 'Bình thường', 'Yêu thích', 'Rất yêu thích']) },
    q9: { type: 'grid', required: true, aware: true, label: 'Bạn đánh giá mức độ đồng ý với những nhận định sau:', items: EVAL_ITEMS, options: scale(LIKERT7) },
    q10: { type: 'text', aware: true, label: 'Điều gì ở chiến dịch khiến bạn ấn tượng hoặc ghi nhớ nhất?' },
    q11: { type: 'text', required: true, aware: true, label: 'Bạn có nhớ câu tagline chính của chiến dịch không? Nếu có, hãy ghi lại theo trí nhớ của bạn.', hint: 'Nếu không nhớ, bạn có thể ghi “Không nhớ”.' },
    q12: { type: 'single', required: true, aware: true, label: 'Bạn đã từng nhìn thấy hoặc nghe đến tagline “Tính Tịch Tình TING, Mua Gì Cũng TÍNH” chưa?', options: YES_NO_UNSURE },
    q13: {
      type: 'single', required: true, aware: true, best: 'B',
      label: 'Theo bạn, chiến dịch Con Nhà “Lính”, Tính Rồi Mua muốn truyền tải thông điệp nào sau đây?',
      options: [
        { v: 'A', l: 'Khuyến khích người trẻ ưu tiên tiết kiệm và hạn chế sử dụng Mua trước - Trả sau (BNPL) trong các hoạt động mua sắm.' },
        { v: 'B', l: 'Khuyến khích người trẻ cân nhắc nhu cầu, tổng chi phí, khả năng chi trả và nghĩa vụ thanh toán trước khi quyết định mua sắm bằng Mua trước - Trả sau (BNPL).' },
        { v: 'C', l: 'Khuyến khích người trẻ tận dụng các ưu đãi và phương thức thanh toán linh hoạt để tối ưu hóa chi tiêu.' },
        { v: 'D', l: 'Khuyến khích người trẻ xây dựng thói quen theo dõi và thanh toán đúng hạn các khoản mua trước trả sau.' }
      ]
    },
    q14: {
      type: 'single', numeric: true, required: true, aware: true,
      label: 'Sau khi tiếp cận chiến dịch, bạn nhận thấy thông điệp về việc cân nhắc trước khi quyết định mua sắm bằng Mua trước - Trả sau (BNPL) có ý nghĩa như thế nào đối với bản thân?',
      // Mã 5 = Rất có ý nghĩa ... 1 = Hoàn toàn không có ý nghĩa
      options: [{ v: 5, l: 'Rất có ý nghĩa' }, { v: 4, l: 'Có ý nghĩa' }, { v: 3, l: 'Bình thường' }, { v: 2, l: 'Ít có ý nghĩa' }, { v: 1, l: 'Hoàn toàn không có ý nghĩa' }]
    },
    q15: { type: 'text', aware: true, label: 'Theo bạn, chiến dịch Con Nhà “Lính”, Tính Rồi Mua có thể cải thiện điều gì để nội dung truyền thông trở nên phù hợp hoặc hữu ích hơn với người trẻ?' },
    wf1: {
      type: 'single', numeric: true, label: 'Bạn đánh giá trải nghiệm Tính Trước Khi Ting như thế nào?',
      options: scale(['Rất không hài lòng', 'Không hài lòng', 'Bình thường', 'Hài lòng', 'Rất hài lòng'])
    },
    wf2: { type: 'text', label: 'Bạn có góp ý nào để cải thiện trải nghiệm Tính Trước Khi Ting không?' }
  };
  Object.assign(fields, DC_FIELDS);
  INT_ITEMS.forEach((it) => { fields[it.key] = { type: 'single', numeric: true, required: true, options: scale(LIKERT7), label: it.l }; });

  return {
    SURVEY_VERSION: 'v3', // tăng khi đổi bảng hỏi; dữ liệu cũ giữ phiên bản cũ để không lẫn khi phân tích
    TEXT_MAX: 2000,
    fields,
    ROUNDS,
    MAIN_ROUNDS,
    CORE_OPTIONS,
    INFO_OPTIONS,
    EVAL_ITEMS,
    INT_ITEMS,
    CHANNELS,
    CONTENT,
    FREQUENCY,
    LIKERT7,
    // Câu 2 = Chưa từng / Không chắc: bỏ qua câu đánh giá nội dung chiến dịch, chuyển đến Decision Check
    KPI: { dcParticipants: 400, fullDecisionCheck: 200 },
    // Phản hồi chưa hoàn thành, không hoạt động quá số phút này được tính là bỏ dở (ít hơn = có thể đang làm)
    ACTIVE_MINUTES: 30,
    VALIDITY: [
      { v: 'valid', l: 'Hợp lệ' },
      { v: 'review', l: 'Cần kiểm tra' },
      { v: 'invalid', l: 'Không hợp lệ' },
      { v: 'test', l: 'Dữ liệu thử nghiệm' }
    ],
    // Từ khóa gợi ý cho Admin khi mã hóa thủ công câu trả lời mở (Câu 1 - nhận biết chiến dịch, Câu 11 - ghi nhớ tagline)
    CAMPAIGN_KEYWORDS: ['con nhà lính', 'con nha linh', 'tính rồi mua', 'tinh roi mua', 'tính trước khi ting', 'tinh truoc khi ting', 'tính tịch tình ting', 'tinh tich tinh ting', 'lính'],
    MESSAGE_KEYWORDS: ['tính tịch tình ting', 'tinh tich tinh ting', 'mua gì cũng tính', 'mua gi cung tinh', 'trước khi ting', 'truoc khi ting', 'tính rồi mua', 'tinh roi mua'],
    LINKS: {
      fanpage: '' // Dán link Fanpage chiến dịch vào đây, ví dụ 'https://www.facebook.com/...'
    },
    texts: {
      title: 'TÍNH TRƯỚC KHI TING',
      tagline: 'Trước khi TING, bạn đã TÍNH chưa?',
      // Nhân vật xuất hiện ở màn giới thiệu (theo thứ tự trái → phải; nhân vật ở giữa to nhất)
      cast: ['em-ut', 'chi-ca', 'chi-tu', 'chi-ba', 'em-trai'],
      // Nhân vật dẫn đường + lời thoại ở đầu từng màn (xóa dòng nào thì màn đó không có nhân vật)
      guides: {
        privacy: { c: 'chi-ba', say: 'Thông tin của bạn được giữ kín nha!' },
        screening: { c: 'em-trai', say: 'Làm quen chút nè!' },
        campaign_awareness: { c: 'chi-ca', say: 'Bạn gặp tụi mình chưa ta?' },
        campaign_channels: { c: 'em-ut', say: 'Thấy tụi mình ở đâu vậy?' },
        campaign_content: { c: 'chi-tu', say: 'Nội dung nào bạn nhớ nhất?' },
        campaign_eval: { c: 'chi-ba-can', say: 'Chấm điểm giúp tụi mình nha!' },
        campaign_recall: { c: 'em-trai-nhay', say: 'Còn nhớ gì không nè?' },
        intention: { c: 'chi-ca', say: 'Lần sau mua sắm thì sao ta?' },
        campaign_message: { c: 'chi-ca-lich', say: 'Sắp xong rồi đó!' }
      },
      intro: [
        'Mua trước, trả sau giúp bạn linh hoạt hơn trong chi tiêu, nhưng trước khi quyết định mua, bạn đã thực sự cân nhắc những gì?',
        'Hãy dành khoảng 7-10 phút để tham gia hành trình Tính Trước Khi Ting và thử xem bạn sẽ đưa ra lựa chọn như thế nào nhé!'
      ],
      privacy: 'Thông tin bạn cung cấp được sử dụng cho mục đích khảo sát và đánh giá hiệu quả chiến dịch ‘Con Nhà “Lính”, Tính Rồi Mua’. Địa chỉ email chỉ dùng để xác nhận người tham gia, không được công khai hay chia sẻ cho bên thứ ba. Dữ liệu sẽ được tổng hợp và phân tích phục vụ mục đích nghiên cứu của dự án.',
      consent: 'Tôi đã đọc và đồng ý tham gia khảo sát.',
      ineligibleTitle: 'Cảm ơn bạn đã quan tâm!',
      ineligible: 'Khảo sát này dành cho bạn trẻ từ 18-24 tuổi, đang sinh sống, học tập hoặc làm việc tại TP.HCM và đã từng hoặc đang sử dụng Mua trước - Trả sau (BNPL). Rất tiếc bạn chưa thuộc nhóm đối tượng của khảo sát lần này. Chúc bạn luôn chi tiêu thông thái!',
      dcIntro: 'Bạn sắp trải qua một số tình huống mua sắm thường gặp trong cuộc sống. Hãy tưởng tượng mình đang thực sự ở trong những tình huống đó và lựa chọn phương án gần nhất với cách bạn sẽ đưa ra quyết định.',
      dcRules: [
        'Mỗi Round là một tình huống, hãy đọc kỹ thông tin trước khi chọn.',
        'Khi đã sang Round tiếp theo, bạn không thể quay lại sửa lựa chọn.',
        'Kết quả sẽ được hiển thị sau khi bạn hoàn thành toàn bộ khảo sát.'
      ],
      intTitle: 'CÒN NHỮNG LẦN MUA SẮM TIẾP THEO?',
      intIntro: 'Hãy cho biết mức độ đồng ý của bạn với những nhận định dưới đây dựa trên suy nghĩ và dự định thực tế của bản thân. Không có câu trả lời đúng hay sai.',
      resultTitle: 'BẠN ĐÃ TÍNH NHỮNG GÌ TRƯỚC KHI TING?',
      statusOk: 'Trả lời đúng',
      statusMore: 'Có thể tìm hiểu thêm',
      finalLabel: 'Trong tình huống mua sắm tổng hợp',
      finalFull: 'Bạn đã lựa chọn xem xét cả bốn yếu tố trọng tâm trước khi đưa ra quyết định.',
      finalChosen: 'Những yếu tố bạn đã xem xét',
      finalMore: 'Những yếu tố có thể xem xét thêm',
      closingTitle: 'TÍNH ĐỦ RỒI HẴNG TING!',
      closing: 'Không phải không mua, mà là tính rồi mới mua.',
      slogan: 'TÍNH TỊCH TÌNH TING - MUA GÌ CŨNG TÍNH!',
      scoreNote: 'Kết quả phản ánh lựa chọn của bạn trong các tình huống giả định, không phải đánh giá hành vi thực tế.',
      doneTitle: 'Cảm ơn bạn đã tham gia!',
      done: 'Câu trả lời của bạn đã được ghi nhận. Lần tới trước khi TING, nhớ TÍNH đủ 4 điều nhé!',
      shareText: 'Trước khi TING, bạn đã TÍNH chưa? Thử hành trình Tính Trước Khi Ting nhé!'
    }
  };
});
