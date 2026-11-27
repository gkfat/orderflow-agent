export type SampleMail = {
    title: string;
    senderName: string;
    senderEmail: string;
    subject: string;
    body: string;
};

/** Fictional demo inputs for the submit form. Not taken from any real customer. */
export const SAMPLE_REQUESTS: SampleMail[] = [
    {
        title: '完整詢價（既有客戶）',
        senderName: '王志明',
        senderEmail: 'purchasing@hongda-machinery.example',
        subject: '詢價 - 螺栓與軸承',
        body: `您好，宏達精機想詢價以下品項：
1. BLT-M8-30 不鏽鋼螺栓 2000 支
2. NUT-M8 螺帽 2000 個
3. BRG-6204 軸承 50 顆
希望 12/20 前到貨，幣別台幣。謝謝！`,
    },
    {
        title: '低於底價 + 急單',
        senderName: 'Amy Walker',
        senderEmail: 'sourcing@kestrel-robotics.example',
        subject: 'RFQ - proximity sensors & couplings',
        body: `Hi, Kestrel Robotics needs 20 pcs of SNS-PRX-M12 proximity sensors at USD 300 each,
and 10 sets of CPL-L075 couplings. Delivery needed within 3 days. Thanks, Amy`,
    },
    {
        title: '沒有料號（需人工指定）',
        senderName: '張建宏',
        senderEmail: 'proc@beichen-metal.example',
        subject: '報價詢問',
        body: '您好，我們是北辰金屬工業。需要 M10 的高張力螺栓大概一千支，還有潤滑脂一箱(12條)，麻煩報價。',
    },
];

/** Assemble the fields into the raw mail text the pipeline receives (same shape as an inbound email). */
export function composeMail(mail: { senderName: string; senderEmail: string; subject: string; body: string }): string {
    const name = mail.senderName.trim();
    const email = mail.senderEmail.trim();
    const sender = name === '' ? email : `${name} <${email}>`;
    const subject = mail.subject.trim();

    return [`寄件者：${sender}`, ...(subject === '' ? [] : [`主旨：${subject}`]), '', mail.body.trim()].join('\n');
}
