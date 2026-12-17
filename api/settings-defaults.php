<?php
// Nilai awal pengaturan. Dipakai endpoint settings dan penyiapan cabang baru.
return [
    'company' => [
        'name' => 'DOKTER AC MOBIL', 'legalName' => '', 'phone' => '', 'email' => '',
        'taxNumber' => '', 'address' => '', 'timezone' => 'Asia/Makassar',
        'invoiceFooter' => 'Terima kasih telah mempercayakan kendaraan Anda kepada kami.',
    ],
    'branchDocumentCodes' => ['BR-001' => 'D', 'BR-002' => 'C', 'BR-003' => 'M'],
    'documents' => [
        'workOrderPrefix' => 'WO-', 'invoicePrefix' => 'INV-',
        'sequenceDigits' => 3, 'resetPeriod' => 'daily',
    ],
    'security' => ['sessionHours' => 8, 'maxLoginAttempts' => 5, 'auditLogEnabled' => true, 'requireBackdateReason' => true],
    'defaultAccounts' => [],
    'ai' => [
        'provider' => 'groq', 'model' => 'openai/gpt-oss-120b',
        'allowCustomerData' => true, 'allowInventoryData' => true,
        'allowFinancialData' => false, 'allowCreateWorkOrder' => true,
    ],
    'pendingReasonTemplates' => [
        ['id' => 'think', 'label' => 'Pikir-pikir', 'isActive' => true],
        ['id' => 'fund', 'label' => 'Menyiapkan dana', 'isActive' => true],
        ['id' => 'schedule', 'label' => 'Menunggu jadwal', 'isActive' => true],
        ['id' => 'other', 'label' => 'Lainnya', 'isActive' => true],
    ],
    'lostSalesReasonTemplates' => [
        ['id' => 'customer-cancel', 'label' => 'Pelanggan membatalkan', 'isActive' => true, 'requiresNote' => false],
        ['id' => 'price-rejected', 'label' => 'Harga tidak disetujui', 'isActive' => true, 'requiresNote' => false],
        ['id' => 'customer-delay', 'label' => 'Pelanggan menunda', 'isActive' => true, 'requiresNote' => false],
        ['id' => 'parts-unavailable', 'label' => 'Suku cadang tidak tersedia', 'isActive' => true, 'requiresNote' => false],
        ['id' => 'other-workshop', 'label' => 'Kendaraan dibawa ke bengkel lain', 'isActive' => true, 'requiresNote' => false],
        ['id' => 'unreachable', 'label' => 'Tidak dapat dihubungi', 'isActive' => true, 'requiresNote' => false],
        ['id' => 'other', 'label' => 'Lainnya', 'isActive' => true, 'requiresNote' => true],
    ],
];
