import { detectFileType, findAttachmentProblem } from './attachment.js';

const pdf = Buffer.from('%PDF-1.7\n...');
const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]);
const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00]);

describe('detectFileType', () => {
  it('recognises PDF, PNG and JPEG by their content, not by what the client says', () => {
    expect(detectFileType(pdf)).toBe('application/pdf');
    expect(detectFileType(png)).toBe('image/png');
    expect(detectFileType(jpeg)).toBe('image/jpeg');
  });

  it('returns null for anything else', () => {
    expect(detectFileType(Buffer.from('MZ\x90\x00 an exe'))).toBeNull();
    expect(detectFileType(Buffer.from('<html></html>'))).toBeNull();
    expect(detectFileType(Buffer.alloc(0))).toBeNull();
  });
});

describe('findAttachmentProblem', () => {
  it('accepts an allowed file within the size limit', () => {
    expect(findAttachmentProblem(pdf, 1000)).toBeNull();
  });

  it('rejects an empty file', () => {
    expect(findAttachmentProblem(Buffer.alloc(0), 1000)).toMatchObject({
      code: 'ATTACHMENT_EMPTY',
    });
  });

  it('rejects a file over the limit', () => {
    expect(findAttachmentProblem(pdf, 5)).toMatchObject({
      code: 'ATTACHMENT_TOO_LARGE',
    });
  });

  it('rejects a type that is not PDF or image', () => {
    expect(
      findAttachmentProblem(Buffer.from('hello world'), 1000),
    ).toMatchObject({
      code: 'ATTACHMENT_TYPE_INVALID',
    });
  });
});
