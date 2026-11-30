import React, { useState, useRef } from "react";
import { 
  Printer, FileDown, Edit3, Trash2, Plus, 
  Image as ImageIcon, CheckCircle2, AlertCircle, 
  FileText, FileBadge, Upload, X
} from "lucide-react";
import { ExamResult, KopHeaderConfig, Question } from "../types";
import { cleanOptionText, cn, formatIndonesianDate, processLogoImage } from "../lib/utils";
import html2canvas from "html2canvas";
import jsPDF from "jspdf";
import { saveAs } from "file-saver";
import {
  Document,
  Packer,
  Paragraph,
  TextRun,
  Table,
  TableRow,
  TableCell,
  WidthType,
  AlignmentType,
  ImageRun,
  BorderStyle,
  VerticalAlign,
  LineRuleType
} from "docx";

function getOptionColumnCount(options?: string[]): number {
  if (!options || options.length === 0) return 1;
  const trimmed = options.map((o) => (o || "").trim());
  if (trimmed.some((o) => o.includes("\n"))) return 1;
  const maxLen = Math.max(...trimmed.map((o) => o.length));
  if (options.length <= 4 && maxLen <= 18) return 4;
  if (options.length === 5 && maxLen <= 14) return 5;
  if (maxLen <= 44) return 2;
  return 1;
}

function getOptionsGridClass(options?: string[]): string {
  const cols = getOptionColumnCount(options);
  if (cols === 5) return "grid-cols-5 gap-x-2 gap-y-0.5";
  if (cols === 4) return "grid-cols-4 gap-x-3 gap-y-0.5";
  if (cols === 2) return "grid-cols-2 gap-x-4 gap-y-0.5";
  return "grid-cols-1 gap-y-0.5";
}

interface ExamPreviewProps {
  result: ExamResult;
  onUpdate: (result: ExamResult) => void;
  initialTab?: "soal" | "kisi" | "rubrik" | "kartu" | "kunci";
  onNotify?: (message: string, type?: "success" | "error") => void;
}

export default function ExamPreview({
  result,
  onUpdate,
  initialTab = "soal",
  onNotify,
}: ExamPreviewProps) {
  const [activeTab, setActiveTab] = useState<"soal" | "kisi" | "rubrik" | "kartu" | "kunci">(initialTab);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingAnswerId, setEditingAnswerId] = useState<string | null>(null);
  const [editingOptionsId, setEditingOptionsId] = useState<string | null>(null);
  const [isEditingKop, setIsEditingKop] = useState(false);
  const [isExportingPdf, setIsExportingPdf] = useState(false);
  const [isExportingWord, setIsExportingWord] = useState(false);
  const previewRef = useRef<HTMLDivElement>(null);
  const leftKopLogoInputRef = useRef<HTMLInputElement>(null);
  const rightKopLogoInputRef = useRef<HTMLInputElement>(null);

  const kop: KopHeaderConfig = result.input.kopHeader || {};

  const updateKopHeader = (
    patch: Partial<KopHeaderConfig>,
    schoolNameOverride?: string,
    examDateOverride?: string
  ) => {
    const updatedKop: KopHeaderConfig = {
      ...kop,
      ...patch,
    };
    onUpdate({
      ...result,
      input: {
        ...result.input,
        ...(schoolNameOverride !== undefined ? { schoolName: schoolNameOverride } : {}),
        ...(examDateOverride !== undefined ? { examDate: examDateOverride } : {}),
        kopHeader: updatedKop,
      },
    });
    try {
      localStorage.setItem("kop_header_template", JSON.stringify(updatedKop));
    } catch {
      // ignore storage errors
    }
  };

  const handleKopLogoUpload = async (side: "leftLogo" | "rightLogo", file: File | undefined) => {
    if (!file) return;
    try {
      const processed = await processLogoImage(file, 320);
      updateKopHeader({ [side]: processed });
      onNotify?.("Logo kop soal berhasil diperbarui.", "success");
    } catch {
      onNotify?.("Gagal memproses gambar logo.", "error");
    }
  };

  // Update activeTab when initialTab changes
  React.useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  const handleEditQuestion = (id: string, text: string) => {
    const questionIndex = result.questions.findIndex(q => q.id === id);
    const updatedQuestions = result.questions.map(q => 
      q.id === id ? { ...q, text } : q
    );
    
    // Update Kartu Soal as well
    const updatedKartuSoal = [...result.kartuSoal];
    if (questionIndex !== -1 && updatedKartuSoal[questionIndex]) {
      updatedKartuSoal[questionIndex] = { ...updatedKartuSoal[questionIndex], soal: text };
    }
    
    onUpdate({ ...result, questions: updatedQuestions, kartuSoal: updatedKartuSoal });
  };

  const handleEditAnswer = (id: string, correctAnswer: string) => {
    const questionIndex = result.questions.findIndex(q => q.id === id);
    const updatedQuestions = result.questions.map(q => 
      q.id === id ? { ...q, correctAnswer } : q
    );
    
    // Update kunciJawaban array
    const updatedKunci = result.kunciJawaban.map((k, i) => {
      if (i === questionIndex) {
        return { ...k, jawaban: correctAnswer };
      }
      return k;
    });

    // Update Kartu Soal as well
    const updatedKartuSoal = [...result.kartuSoal];
    if (questionIndex !== -1 && updatedKartuSoal[questionIndex]) {
      updatedKartuSoal[questionIndex] = { ...updatedKartuSoal[questionIndex], kunciJawaban: correctAnswer };
    }

    onUpdate({ 
      ...result, 
      questions: updatedQuestions, 
      kunciJawaban: updatedKunci,
      kartuSoal: updatedKartuSoal
    });
  };

  const handleEditOption = (questionId: string, optionIndex: number, value: string) => {
    const updatedQuestions = result.questions.map(q => {
      if (q.id === questionId && q.options) {
        const newOptions = [...q.options];
        newOptions[optionIndex] = value;
        return { ...q, options: newOptions };
      }
      return q;
    });
    onUpdate({ ...result, questions: updatedQuestions });
  };

  const handleDeleteQuestion = (index: number) => {
    const updatedQuestions = result.questions.filter((_, i) => i !== index);
    
    // Update all related arrays
    const updatedKunci = result.kunciJawaban
      .filter((_, i) => i !== index)
      .map((k, i) => ({ ...k, no: i + 1 }));
      
    const updatedKisiKisi = result.kisiKisi
      .filter((_, i) => i !== index)
      .map((k, i) => ({ ...k, no: i + 1, nomorSoal: i + 1 }));
      
    const updatedRubrik = result.rubrik
      .filter(r => r.noSoal !== index + 1)
      .map(r => {
        if (r.noSoal > index + 1) {
          return { ...r, noSoal: r.noSoal - 1 };
        }
        return r;
      });
      
    const updatedKartuSoal = result.kartuSoal.filter((_, i) => i !== index);
      
    onUpdate({ 
      ...result, 
      questions: updatedQuestions, 
      kunciJawaban: updatedKunci,
      kisiKisi: updatedKisiKisi,
      rubrik: updatedRubrik,
      kartuSoal: updatedKartuSoal
    });
  };

  const handleAddQuestion = () => {
    const newQuestion: Question = {
      id: crypto.randomUUID(),
      type: "pilihan ganda",
      text: "Tuliskan soal baru di sini...",
      options: ["Opsi a", "Opsi b", "Opsi c", "Opsi d"],
      correctAnswer: "a",
      cognitiveLevel: "c1",
      difficulty: "mudah"
    };
    
    const updatedQuestions = [...result.questions, newQuestion];
    const newIndex = updatedQuestions.length;
    
    const updatedKunci = [...result.kunciJawaban, { 
      no: newIndex, 
      jawaban: newQuestion.correctAnswer,
      penjelasan: "Penjelasan jawaban..."
    }];
    
    const updatedKisiKisi = [...result.kisiKisi, {
      no: newIndex,
      kompetensiDasar: "...",
      materi: result.input.topic,
      indikatorSoal: "...",
      levelKognitif: "c1",
      bentukSoal: "Pilihan Ganda",
      nomorSoal: newIndex
    }];
    
    const updatedRubrik = [...result.rubrik, {
      noSoal: newIndex,
      aspek: "Ketepatan Jawaban",
      kriteria: "Jawaban benar",
      skor: 1
    }];
    
    const updatedKartuSoal = [...result.kartuSoal, {
      kompetensiDasar: "...",
      materi: result.input.topic,
      indikatorSoal: "...",
      levelKognitif: "c1",
      soal: newQuestion.text,
      kunciJawaban: newQuestion.correctAnswer
    }];
    
    onUpdate({ 
      ...result, 
      questions: updatedQuestions, 
      kunciJawaban: updatedKunci,
      kisiKisi: updatedKisiKisi,
      rubrik: updatedRubrik,
      kartuSoal: updatedKartuSoal
    });
  };

  const handleAddImage = (id: string) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = "image/*";
    input.onchange = (e: any) => {
      const file = e.target.files[0];
      if (file) {
        const reader = new FileReader();
        reader.onload = (re) => {
          const updatedQuestions = result.questions.map(q => 
            q.id === id ? { ...q, image: re.target?.result as string } : q
          );
          onUpdate({ ...result, questions: updatedQuestions });
        };
        reader.readAsDataURL(file);
      }
    };
    input.click();
  };

  const handleRemoveImage = (id: string) => {
    const updatedQuestions = result.questions.map(q => 
      q.id === id ? { ...q, image: undefined } : q
    );
    onUpdate({ ...result, questions: updatedQuestions });
  };

  const handlePrint = async () => {
    setIsEditingKop(false);
    setEditingId(null);
    setEditingAnswerId(null);
    setEditingOptionsId(null);

    await new Promise((resolve) => setTimeout(resolve, 180));
    window.print();
  };

  const handleExportPDF = async () => {
    if (!previewRef.current || isExportingPdf) return;
    setIsEditingKop(false);
    setEditingId(null);
    setEditingAnswerId(null);
    setEditingOptionsId(null);
    setIsExportingPdf(true);

    // Wait for React to hide editor controls and apply compact export styling
    await new Promise((resolve) => setTimeout(resolve, 220));

    try {
      const targetEl = previewRef.current;
      const scale = 2;
      const containerRect = targetEl.getBoundingClientRect();

      const avoidBlocks = Array.from(
        targetEl.querySelectorAll<HTMLElement>(".pdf-avoid-break")
      ).map((el) => {
        const rect = el.getBoundingClientRect();
        return {
          top: Math.max(0, (rect.top - containerRect.top) * scale),
          bottom: Math.max(0, (rect.bottom - containerRect.top) * scale),
        };
      });

      const canvas = await html2canvas(targetEl, {
        scale,
        useCORS: true,
        logging: false,
        backgroundColor: "#ffffff",
        onclone: (clonedDoc) => {
          // Ensure no editor controls appear in the exported PDF
          clonedDoc.querySelectorAll(".export-hidden").forEach((el) => el.remove());

          // Fix for html2canvas not supporting oklch colors (Tailwind v4 default)
          const allElements = Array.from(clonedDoc.getElementsByTagName("*")) as HTMLElement[];
          allElements.forEach((el) => {
            const style = window.getComputedStyle(el);

            if (style.color.includes("oklch")) {
              el.style.color = "rgb(0, 0, 0)";
            }
            if (style.backgroundColor.includes("oklch")) {
              el.style.backgroundColor = "rgb(255, 255, 255)";
            }
            if (style.borderColor.includes("oklch")) {
              el.style.borderColor = "rgb(200, 200, 200)";
            }
            if (style.boxShadow.includes("oklch")) {
              el.style.boxShadow = "none";
            }

            el.style.color = style.color;
            el.style.backgroundColor = style.backgroundColor;
            el.style.borderColor = style.borderColor;
          });
        },
      });

      const pdf = new jsPDF("p", "mm", "a4");
      const pageWidth = pdf.internal.pageSize.getWidth();
      const pageHeight = pdf.internal.pageSize.getHeight();
      const marginX = 12;
      const marginY = 12;
      const contentWidthMm = pageWidth - marginX * 2;
      const contentHeightMm = pageHeight - marginY * 2;

      const pxPerMm = canvas.width / contentWidthMm;
      const maxSlicePx = Math.floor(contentHeightMm * pxPerMm);

      let cursorY = 0;
      let pageIndex = 0;

      while (cursorY < canvas.height - 2) {
        let sliceEndY = Math.min(canvas.height, cursorY + maxSlicePx);

        if (sliceEndY < canvas.height) {
          const straddling = avoidBlocks.find(
            (b) =>
              b.top > cursorY + 24 &&
              b.top < sliceEndY &&
              b.bottom > sliceEndY &&
              b.bottom - b.top < maxSlicePx * 0.85
          );
          if (straddling) {
            sliceEndY = Math.max(cursorY + 40, Math.floor(straddling.top) - 4);
          }
        }

        const sliceHeight = Math.max(1, sliceEndY - cursorY);
        const pageCanvas = document.createElement("canvas");
        pageCanvas.width = canvas.width;
        pageCanvas.height = sliceHeight;

        const ctx = pageCanvas.getContext("2d");
        if (ctx) {
          ctx.fillStyle = "#ffffff";
          ctx.fillRect(0, 0, pageCanvas.width, pageCanvas.height);
          ctx.drawImage(
            canvas,
            0,
            cursorY,
            canvas.width,
            sliceHeight,
            0,
            0,
            canvas.width,
            sliceHeight
          );
        }

        if (pageIndex > 0) {
          pdf.addPage();
        }
        const imgData = pageCanvas.toDataURL("image/jpeg", 0.96);
        const sliceHeightMm = sliceHeight / pxPerMm;
        pdf.addImage(imgData, "JPEG", marginX, marginY, contentWidthMm, sliceHeightMm);

        cursorY = sliceEndY;
        pageIndex += 1;
      }

      const fileName = `${activeTab.toUpperCase()}_${result.input.subject}_${result.input.topic}.pdf`;
      pdf.save(fileName);
      onNotify?.("PDF berhasil diekspor.", "success");
    } catch (error) {
      console.error("PDF Export failed:", error);
      onNotify?.("Gagal mengekspor PDF. Silakan coba lagi.", "error");
    } finally {
      setIsExportingPdf(false);
    }
  };

  const handleExportWord = async () => {
    if (isExportingWord) return;
    setIsExportingWord(true);
    // Clear editing states before export
    setEditingId(null);
    setEditingAnswerId(null);
    setEditingOptionsId(null);
    
    try {
      // Helper to convert base64 to Uint8Array for docx images
      const base64ToUint8Array = (base64: string) => {
        const base64String = base64.split(",")[1];
        const binaryString = window.atob(base64String);
        const bytes = new Uint8Array(binaryString.length);
        for (let i = 0; i < binaryString.length; i++) {
          bytes[i] = binaryString.charCodeAt(i);
        }
        return bytes;
      };

      const noBorder = { style: BorderStyle.NONE, size: 0, color: "FFFFFF" };
      const borderlessCellBorders = {
        top: noBorder,
        bottom: noBorder,
        left: noBorder,
        right: noBorder,
      };

      const makeLogoCell = (logoDataUrl?: string) => {
        if (logoDataUrl) {
          try {
            const bytes = base64ToUint8Array(logoDataUrl);
            return new TableCell({
              width: { size: 15, type: WidthType.PERCENTAGE },
              verticalAlign: VerticalAlign.CENTER,
              borders: borderlessCellBorders,
              children: [
                new Paragraph({
                  alignment: AlignmentType.CENTER,
                  children: [
                    new ImageRun({
                      data: bytes,
                      transformation: { width: 64, height: 64 },
                    } as any),
                  ],
                }),
              ],
            });
          } catch {
            // fallback empty cell
          }
        }
        return new TableCell({
          width: { size: 15, type: WidthType.PERCENTAGE },
          borders: borderlessCellBorders,
          children: [new Paragraph({ children: [] })],
        });
      };

      const centerKopParagraphs: Paragraph[] = [];
      if (kop.institutionName) {
        centerKopParagraphs.push(
          new Paragraph({
            alignment: AlignmentType.CENTER,
            children: [
              new TextRun({
                text: kop.institutionName.toUpperCase(),
                bold: true,
                size: 22,
              }),
            ],
          })
        );
      }
      centerKopParagraphs.push(
        new Paragraph({
          alignment: AlignmentType.CENTER,
          children: [
            new TextRun({
              text: (result.input.schoolName || "").toUpperCase(),
              bold: true,
              size: 30,
            }),
          ],
        })
      );
      if (kop.schoolAddress) {
        centerKopParagraphs.push(
          new Paragraph({
            alignment: AlignmentType.CENTER,
            children: [
              new TextRun({
                text: kop.schoolAddress,
                size: 18,
              }),
            ],
          })
        );
      }
      centerKopParagraphs.push(
        new Paragraph({
          alignment: AlignmentType.CENTER,
          spacing: { before: 120 },
          children: [
            new TextRun({
              text: (kop.examTitle || "UJIAN AKHIR SEMESTER / PENILAIAN HARIAN").toUpperCase(),
              bold: true,
              size: 24,
            }),
          ],
        }),
        new Paragraph({
          alignment: AlignmentType.CENTER,
          children: [
            new TextRun({
              text: kop.academicYear || "Tahun Pelajaran 2026/2027",
              italics: true,
              size: 20,
            }),
          ],
        })
      );

      const kopTable = new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        borders: {
          top: noBorder,
          left: noBorder,
          right: noBorder,
          insideHorizontal: noBorder,
          insideVertical: noBorder,
          bottom: { style: BorderStyle.DOUBLE, size: 12, color: "000000" },
        },
        rows: [
          new TableRow({
            children: [
              makeLogoCell(kop.leftLogo),
              new TableCell({
                width: { size: 70, type: WidthType.PERCENTAGE },
                verticalAlign: VerticalAlign.CENTER,
                borders: borderlessCellBorders,
                children: centerKopParagraphs,
              }),
              makeLogoCell(kop.rightLogo),
            ],
          }),
        ],
      });

      const showStudent = kop.showStudentIdentity !== false;
      const studentDefaults = kop.studentIdentityDefaults || {};
      const thinBlackBorder = { style: BorderStyle.SINGLE, size: 6, color: "000000" };
      const cellBorders = {
        top: thinBlackBorder,
        bottom: thinBlackBorder,
        left: thinBlackBorder,
        right: thinBlackBorder,
      };

      const singleLineSpacing = {
        line: 240,
        lineRule: LineRuleType.AUTO,
        before: 0,
        after: 0,
      };

      const makeInfoCell = (label: string, value: string, widthPct: number) =>
        new TableCell({
          width: { size: widthPct, type: WidthType.PERCENTAGE },
          borders: cellBorders,
          margins: { top: 40, bottom: 40, left: 80, right: 80 },
          children: [
            new Paragraph({
              spacing: singleLineSpacing,
              children: [
                new TextRun({ text: `${label}: `, bold: true, size: 20 }),
                new TextRun({ text: value, size: 20 }),
              ],
            }),
          ],
        });

      const infoRows: TableRow[] = showStudent
        ? [
            new TableRow({
              children: [
                makeInfoCell("Mata Pelajaran", result.input.subject, 50),
                makeInfoCell(
                  "Nama Lengkap",
                  studentDefaults.namaLengkap || "........................................",
                  50
                ),
              ],
            }),
            new TableRow({
              children: [
                makeInfoCell("Waktu Pengerjaan", kop.examDuration || "90 Menit", 50),
                makeInfoCell(
                  "NISN / No. Absen",
                  studentDefaults.nisn || "........................................",
                  50
                ),
              ],
            }),
            new TableRow({
              children: [
                makeInfoCell(
                  "Tanggal Ujian",
                  formatIndonesianDate(result.input.examDate) || result.input.teacherName || "-",
                  50
                ),
                makeInfoCell(
                  "Kelas",
                  studentDefaults.kelas || "........................................",
                  50
                ),
              ],
            }),
            new TableRow({
              children: [
                makeInfoCell(
                  "Kurikulum / Topik",
                  `${result.input.curriculum} · ${result.input.topic}`,
                  50
                ),
                makeInfoCell("Nilai", studentDefaults.nilai || "[              ]", 50),
              ],
            }),
          ]
        : [
            new TableRow({
              children: [
                makeInfoCell("Mata Pelajaran", result.input.subject, 50),
                makeInfoCell(
                  "Tanggal Ujian",
                  formatIndonesianDate(result.input.examDate) || result.input.teacherName || "-",
                  50
                ),
              ],
            }),
            new TableRow({
              children: [
                makeInfoCell("Waktu Pengerjaan", kop.examDuration || "90 Menit", 50),
                makeInfoCell("Kelas / Fase", `${result.input.className} / ${result.input.phase}`, 50),
              ],
            }),
            new TableRow({
              children: [
                makeInfoCell("Kurikulum", result.input.curriculum, 50),
                makeInfoCell("Topik", result.input.topic, 50),
              ],
            }),
          ];

      const infoTable = new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        rows: infoRows,
      });

      let children: any[] = [
        kopTable,
        new Paragraph({ children: [], spacing: { ...singleLineSpacing, before: 60, after: 0 } }),
        infoTable,
        new Paragraph({ children: [], spacing: { ...singleLineSpacing, before: 80, after: 40 } }),
      ];

      if (activeTab === "soal") {
        children.push(
          new Paragraph({
            children: [new TextRun({ text: "I. SOAL UJIAN", bold: true, size: 24 })],
            spacing: { ...singleLineSpacing, before: 40, after: 80 },
          }),
          ...result.questions.flatMap((q, i) => {
            const blocks: any[] = [
              new Paragraph({
                children: [
                  new TextRun({ text: `${i + 1}. `, bold: true, size: 21 }),
                  new TextRun({ text: q.text, size: 21 }),
                ],
                spacing: { ...singleLineSpacing, before: 70, after: 20 },
              }),
            ];

            if (q.image) {
              try {
                const imageBytes = base64ToUint8Array(q.image);
                blocks.push(
                  new Paragraph({
                    children: [
                      new ImageRun({
                        data: imageBytes,
                        transformation: {
                          width: 340,
                          height: 210,
                        },
                      } as any),
                    ],
                    alignment: AlignmentType.CENTER,
                    spacing: { ...singleLineSpacing, before: 60, after: 60 },
                  })
                );
              } catch (e) {
                console.error("Failed to add image to Word:", e);
              }
            }

            if (q.options && q.options.length > 0) {
              const cols = getOptionColumnCount(q.options);
              if (cols > 1) {
                const colWidthPct = Math.floor(95 / cols);
                const optRows: TableRow[] = [];
                for (let idx = 0; idx < q.options.length; idx += cols) {
                  const rowCells: TableCell[] = [
                    new TableCell({
                      width: { size: 5, type: WidthType.PERCENTAGE },
                      borders: borderlessCellBorders,
                      margins: { top: 10, bottom: 10, left: 0, right: 0 },
                      children: [new Paragraph({ spacing: singleLineSpacing, children: [] })],
                    }),
                  ];

                  for (let c = 0; c < cols; c++) {
                    const optIdx = idx + c;
                    const optText = q.options[optIdx];
                    rowCells.push(
                      new TableCell({
                        width: { size: colWidthPct, type: WidthType.PERCENTAGE },
                        borders: borderlessCellBorders,
                        margins: { top: 10, bottom: 10, left: 30, right: 30 },
                        children: [
                          new Paragraph({
                            spacing: singleLineSpacing,
                            children:
                              optText !== undefined
                                ? [
                                    new TextRun({
                                      text: `${String.fromCharCode(97 + optIdx)}. `,
                                      bold: true,
                                      size: 20,
                                    }),
                                    new TextRun({ text: cleanOptionText(optText), size: 20 }),
                                  ]
                                : [],
                          }),
                        ],
                      })
                    );
                  }
                  optRows.push(new TableRow({ children: rowCells }));
                }

                blocks.push(
                  new Table({
                    width: { size: 100, type: WidthType.PERCENTAGE },
                    borders: {
                      top: noBorder,
                      bottom: noBorder,
                      left: noBorder,
                      right: noBorder,
                      insideHorizontal: noBorder,
                      insideVertical: noBorder,
                    },
                    rows: optRows,
                  })
                );
              } else {
                q.options.forEach((opt, optIdx) => {
                  blocks.push(
                    new Paragraph({
                      children: [
                        new TextRun({
                          text: `${String.fromCharCode(97 + optIdx)}. `,
                          bold: true,
                          size: 20,
                        }),
                        new TextRun({ text: cleanOptionText(opt), size: 20 }),
                      ],
                      indent: { left: 360 },
                      spacing: singleLineSpacing,
                    })
                  );
                });
              }
            }

            return blocks;
          })
        );
      } else if (activeTab === "kisi") {
        children.push(
          new Paragraph({
            children: [new TextRun({ text: "II. KISI-KISI SOAL", bold: true, size: 24 })],
            spacing: { ...singleLineSpacing, before: 40, after: 100 },
          }),
          new Table({
            width: { size: 100, type: WidthType.PERCENTAGE },
            rows: [
              new TableRow({
                children: ["No", "Kompetensi Dasar", "Materi", "Indikator", "Level", "Bentuk", "No Soal"].map(
                  (text) =>
                    new TableCell({
                      margins: { top: 40, bottom: 40, left: 60, right: 60 },
                      children: [
                        new Paragraph({
                          spacing: singleLineSpacing,
                          children: [new TextRun({ text, bold: true, size: 18 })],
                        }),
                      ],
                    })
                ),
              }),
              ...result.kisiKisi.map(
                (item) =>
                  new TableRow({
                    children: [
                      item.no.toString(),
                      item.kompetensiDasar,
                      item.materi,
                      item.indikatorSoal,
                      item.levelKognitif.toUpperCase(),
                      item.bentukSoal,
                      item.nomorSoal.toString(),
                    ].map(
                      (text) =>
                        new TableCell({
                          margins: { top: 30, bottom: 30, left: 60, right: 60 },
                          children: [
                            new Paragraph({
                              spacing: singleLineSpacing,
                              children: [new TextRun({ text, size: 18 })],
                            }),
                          ],
                        })
                    ),
                  })
              ),
            ],
          })
        );
      } else if (activeTab === "rubrik") {
        const groupedRubrik = result.questions.map((q) => ({
          questionNo: result.questions.indexOf(q) + 1,
          items: result.rubrik.filter((r) => r.noSoal === result.questions.indexOf(q) + 1),
        }));

        children.push(
          new Paragraph({
            children: [new TextRun({ text: "III. RUBRIK PENILAIAN", bold: true, size: 24 })],
            spacing: { ...singleLineSpacing, before: 40, after: 100 },
          }),
          ...groupedRubrik.flatMap((group) => [
            new Paragraph({
              children: [new TextRun({ text: `Soal Nomor ${group.questionNo}`, bold: true, size: 20 })],
              spacing: { ...singleLineSpacing, before: 100, after: 40 },
            }),
            new Table({
              width: { size: 100, type: WidthType.PERCENTAGE },
              rows: [
                new TableRow({
                  children: ["Aspek Penilaian", "Kriteria Skor", "Skor"].map(
                    (text) =>
                      new TableCell({
                        margins: { top: 30, bottom: 30, left: 60, right: 60 },
                        children: [
                          new Paragraph({
                            spacing: singleLineSpacing,
                            children: [new TextRun({ text, bold: true, size: 18 })],
                          }),
                        ],
                      })
                  ),
                }),
                ...group.items.map(
                  (item) =>
                    new TableRow({
                      children: [item.aspek, item.kriteria, item.skor.toString()].map(
                        (text) =>
                          new TableCell({
                            margins: { top: 30, bottom: 30, left: 60, right: 60 },
                            children: [
                              new Paragraph({
                                spacing: singleLineSpacing,
                                children: [new TextRun({ text, size: 18 })],
                              }),
                            ],
                          })
                      ),
                    })
                ),
              ],
            }),
          ])
        );
      } else if (activeTab === "kartu") {
        children.push(
          new Paragraph({
            children: [new TextRun({ text: "IV. KARTU SOAL", bold: true, size: 24 })],
            spacing: { ...singleLineSpacing, before: 40, after: 100 },
          }),
          ...result.kartuSoal.flatMap((item, idx) => [
            new Paragraph({
              children: [
                new TextRun({
                  text: `Kartu Soal ${idx + 1} · Materi: ${item.materi} | Level: ${item.levelKognitif.toUpperCase()}`,
                  bold: true,
                  size: 20,
                }),
              ],
              spacing: { ...singleLineSpacing, before: 100, after: 20 },
            }),
            new Paragraph({
              spacing: singleLineSpacing,
              children: [new TextRun({ text: `Indikator: ${item.indikatorSoal}`, italics: true, size: 18 })],
            }),
            new Paragraph({
              spacing: singleLineSpacing,
              children: [new TextRun({ text: `Soal: ${item.soal}`, size: 20 })],
            }),
            new Paragraph({
              spacing: { ...singleLineSpacing, after: 40 },
              children: [
                new TextRun({ text: `Kunci: ${item.kunciJawaban}`, bold: true, color: "008000", size: 20 }),
              ],
            }),
            new Paragraph({
              spacing: singleLineSpacing,
              children: [new TextRun({ text: "--------------------------------------------------", size: 18 })],
            }),
          ])
        );
      } else if (activeTab === "kunci") {
        children.push(
          new Paragraph({
            children: [new TextRun({ text: "V. KUNCI JAWABAN", bold: true, size: 24 })],
            spacing: { ...singleLineSpacing, before: 40, after: 100 },
          }),
          ...result.kunciJawaban.map(
            (item) =>
              new Paragraph({
                children: [
                  new TextRun({ text: `${item.no}. Jawaban: ${item.jawaban}`, bold: true, size: 20 }),
                  new TextRun({
                    text: item.penjelasan ? ` — ${item.penjelasan}` : "",
                    size: 19,
                  }),
                ],
                spacing: { ...singleLineSpacing, before: 50, after: 20 },
              })
          )
        );
      }

      const doc = new Document({
        styles: {
          default: {
            document: {
              run: {
                font: "Times New Roman",
                size: 21,
              },
              paragraph: {
                spacing: singleLineSpacing,
              },
            },
          },
        },
        sections: [
          {
            properties: {
              page: {
                size: {
                  width: 11906,
                  height: 16838,
                },
                margin: {
                  top: 720,
                  bottom: 720,
                  left: 850,
                  right: 850,
                },
              },
            },
            children: children,
          },
        ],
      });

      const blob = await Packer.toBlob(doc);
      saveAs(blob, `${activeTab.toUpperCase()}_${result.input.subject}_${result.input.topic}.docx`);
      onNotify?.("Dokumen Word (.docx) berhasil diekspor.", "success");
    } catch (error) {
      console.error("Word Export failed:", error);
      onNotify?.("Gagal mengekspor Word. Silakan coba lagi.", "error");
    } finally {
      setIsExportingWord(false);
    }
  };

  return (
    <div className="space-y-6 pb-20 print:space-y-0 print:pb-0">
      {/* Workspace Toolbar: Tabs + Export Actions */}
      <div className="bg-white p-3 rounded-2xl border border-slate-200 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3 sticky top-20 z-20 print:hidden">
        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl overflow-x-auto">
          {[
            { id: "soal", label: "Hasil Soal", icon: FileText },
            { id: "kisi", label: "Kisi-Kisi", icon: ListChecks },
            { id: "rubrik", label: "Rubrik", icon: CheckCircle2 },
            { id: "kartu", label: "Kartu Soal", icon: AlertCircle },
            { id: "kunci", label: "Kunci Jawaban", icon: CheckCircle2 },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id as any)}
              className={cn(
                "flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0",
                activeTab === tab.id
                  ? "bg-white text-slate-900 shadow-xs"
                  : "text-slate-600 hover:text-slate-900"
              )}
            >
              <tab.icon
                className={cn(
                  "w-3.5 h-3.5",
                  activeTab === tab.id ? "text-green-600" : "text-slate-400"
                )}
              />
              <span>{tab.label}</span>
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setIsEditingKop((prev) => !prev)}
            className={cn(
              "inline-flex items-center gap-1.5 border px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0",
              isEditingKop
                ? "bg-orange-50 border-orange-400 text-orange-700"
                : "bg-white border-orange-300 text-slate-700 hover:bg-orange-50/50"
            )}
          >
            <FileBadge className="w-3.5 h-3.5 text-orange-600" />
            <span>{isEditingKop ? "Tutup Edit Kop" : "Edit Kop & Logo"}</span>
          </button>
          <button
            type="button"
            onClick={handlePrint}
            className="inline-flex items-center gap-1.5 bg-white border border-slate-200 text-slate-700 px-3.5 py-2 rounded-lg text-xs font-semibold hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Cetak</span>
          </button>
          <button
            type="button"
            disabled={isExportingPdf}
            onClick={handleExportPDF}
            className="inline-flex items-center gap-1.5 bg-orange-500 text-white px-3.5 py-2 rounded-lg text-xs font-semibold hover:bg-orange-600 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0"
          >
            <FileDown className="w-3.5 h-3.5" />
            <span>{isExportingPdf ? "Menyimpan..." : "Simpan PDF"}</span>
          </button>
          <button
            type="button"
            disabled={isExportingWord}
            onClick={handleExportWord}
            className="inline-flex items-center gap-1.5 bg-green-600 text-white px-3.5 py-2 rounded-lg text-xs font-semibold hover:bg-green-700 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0"
          >
            <FileText className="w-3.5 h-3.5" />
            <span>{isExportingWord ? "Menyimpan..." : "Simpan Word"}</span>
          </button>
        </div>
      </div>

      {/* Inline Kop Soal & Logo Editor Panel */}
      {isEditingKop && (
        <div className="bg-white p-5 sm:p-6 rounded-2xl border border-orange-300 space-y-5 print:hidden">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <div>
              <h2 className="font-display text-base font-bold text-slate-900">
                Pengaturan Header Kop Soal & Logo Kiri / Kanan
              </h2>
              <p className="text-xs text-slate-500">
                Perubahan langsung tampil di pratinjau A4, ekspor PDF, Word, dan cetak.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setIsEditingKop(false)}
              className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg"
              aria-label="Tutup editor kop"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {/* Logo Kiri */}
            <div className="p-3.5 rounded-xl border border-orange-200 bg-slate-50 flex items-center gap-3">
              <input
                ref={leftKopLogoInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                  handleKopLogoUpload("leftLogo", e.target.files?.[0]);
                  e.target.value = "";
                }}
              />
              <div className="w-14 h-14 rounded-lg border border-slate-200 bg-white flex items-center justify-center overflow-hidden shrink-0">
                {kop.leftLogo ? (
                  <img src={kop.leftLogo} alt="Logo Kiri" className="w-full h-full object-contain p-1" />
                ) : (
                  <ImageIcon className="w-5 h-5 text-slate-300" />
                )}
              </div>
              <div className="flex-1 min-w-0 space-y-1.5">
                <p className="text-xs font-semibold text-slate-800">Logo Kiri (Instansi)</p>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => leftKopLogoInputRef.current?.click()}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-white border border-orange-300 text-xs font-semibold text-slate-700 hover:border-orange-500"
                  >
                    <Upload className="w-3 h-3 text-orange-600" />
                    <span>{kop.leftLogo ? "Ganti" : "Upload"}</span>
                  </button>
                  {kop.leftLogo && (
                    <button
                      type="button"
                      onClick={() => updateKopHeader({ leftLogo: "" })}
                      className="text-xs text-red-600 hover:underline font-medium"
                    >
                      Hapus
                    </button>
                  )}
                </div>
              </div>
            </div>

            {/* Logo Kanan */}
            <div className="p-3.5 rounded-xl border border-orange-200 bg-slate-50 flex items-center gap-3">
              <input
                ref={rightKopLogoInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                  handleKopLogoUpload("rightLogo", e.target.files?.[0]);
                  e.target.value = "";
                }}
              />
              <div className="w-14 h-14 rounded-lg border border-slate-200 bg-white flex items-center justify-center overflow-hidden shrink-0">
                {kop.rightLogo ? (
                  <img src={kop.rightLogo} alt="Logo Kanan" className="w-full h-full object-contain p-1" />
                ) : (
                  <ImageIcon className="w-5 h-5 text-slate-300" />
                )}
              </div>
              <div className="flex-1 min-w-0 space-y-1.5">
                <p className="text-xs font-semibold text-slate-800">Logo Kanan (Sekolah)</p>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => rightKopLogoInputRef.current?.click()}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-white border border-orange-300 text-xs font-semibold text-slate-700 hover:border-orange-500"
                  >
                    <Upload className="w-3 h-3 text-orange-600" />
                    <span>{kop.rightLogo ? "Ganti" : "Upload"}</span>
                  </button>
                  {kop.rightLogo && (
                    <button
                      type="button"
                      onClick={() => updateKopHeader({ rightLogo: "" })}
                      className="text-xs text-red-600 hover:underline font-medium"
                    >
                      Hapus
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            <div className="space-y-1">
              <label className="text-xs font-semibold text-slate-700">Instansi Induk / Dinas / Yayasan</label>
              <input
                className="w-full px-3 py-2 rounded-lg border border-orange-300 focus:border-orange-500 outline-none text-xs"
                placeholder="Contoh: PEMERINTAH PROVINSI DKI JAKARTA · DINAS PENDIDIKAN"
                value={kop.institutionName || ""}
                onChange={(e) => updateKopHeader({ institutionName: e.target.value })}
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-semibold text-slate-700">Nama Sekolah</label>
              <input
                className="w-full px-3 py-2 rounded-lg border border-orange-300 focus:border-orange-500 outline-none text-xs"
                value={result.input.schoolName}
                onChange={(e) => updateKopHeader({}, e.target.value)}
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-semibold text-slate-700">Alamat & Kontak Sekolah</label>
              <input
                className="w-full px-3 py-2 rounded-lg border border-orange-300 focus:border-orange-500 outline-none text-xs"
                placeholder="Jl. Pendidikan No. 10 · Telp. (021) 555-0192"
                value={kop.schoolAddress || ""}
                onChange={(e) => updateKopHeader({ schoolAddress: e.target.value })}
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-semibold text-slate-700">Tanggal Pelaksanaan Ujian</label>
              <input
                type="date"
                className="w-full px-3 py-2 rounded-lg border border-orange-300 focus:border-orange-500 outline-none text-xs"
                value={result.input.examDate || ""}
                onChange={(e) => updateKopHeader({}, undefined, e.target.value)}
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-semibold text-slate-700">Judul Ujian</label>
              <input
                className="w-full px-3 py-2 rounded-lg border border-orange-300 focus:border-orange-500 outline-none text-xs"
                placeholder="PENILAIAN AKHIR SEMESTER"
                value={kop.examTitle || ""}
                onChange={(e) => updateKopHeader({ examTitle: e.target.value })}
              />
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <div className="space-y-1">
                <label className="text-xs font-semibold text-slate-700">Tahun Pelajaran</label>
                <input
                  className="w-full px-3 py-2 rounded-lg border border-orange-300 focus:border-orange-500 outline-none text-xs"
                  placeholder="Tahun Pelajaran 2026/2027"
                  value={kop.academicYear || ""}
                  onChange={(e) => updateKopHeader({ academicYear: e.target.value })}
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-semibold text-slate-700">Waktu Pengerjaan</label>
                <input
                  className="w-full px-3 py-2 rounded-lg border border-orange-300 focus:border-orange-500 outline-none text-xs"
                  placeholder="90 Menit"
                  value={kop.examDuration || ""}
                  onChange={(e) => updateKopHeader({ examDuration: e.target.value })}
                />
              </div>
            </div>
          </div>

          <div className="pt-3 border-t border-slate-100 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-slate-800">
                Tabel Isian Identitas Siswa (Nama Lengkap, NISN/No. Absen, Kelas, Nilai)
              </span>
              <label className="inline-flex items-center gap-2 cursor-pointer text-xs font-medium text-slate-700">
                <input
                  type="checkbox"
                  checked={kop.showStudentIdentity !== false}
                  onChange={(e) => updateKopHeader({ showStudentIdentity: e.target.checked })}
                  className="accent-green-600 w-4 h-4 rounded"
                />
                <span>Tampilkan di Lembar Soal</span>
              </label>
            </div>

            {kop.showStudentIdentity !== false && (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                <input
                  className="w-full px-3 py-2 rounded-lg border border-orange-300 focus:border-orange-500 outline-none text-xs"
                  placeholder="Nama Lengkap (opsional)"
                  value={kop.studentIdentityDefaults?.namaLengkap || ""}
                  onChange={(e) =>
                    updateKopHeader({
                      studentIdentityDefaults: {
                        ...kop.studentIdentityDefaults,
                        namaLengkap: e.target.value,
                      },
                    })
                  }
                />
                <input
                  className="w-full px-3 py-2 rounded-lg border border-orange-300 focus:border-orange-500 outline-none text-xs"
                  placeholder="NISN / No. Absen (opsional)"
                  value={kop.studentIdentityDefaults?.nisn || ""}
                  onChange={(e) =>
                    updateKopHeader({
                      studentIdentityDefaults: {
                        ...kop.studentIdentityDefaults,
                        nisn: e.target.value,
                      },
                    })
                  }
                />
                <input
                  className="w-full px-3 py-2 rounded-lg border border-orange-300 focus:border-orange-500 outline-none text-xs"
                  placeholder="Kelas (opsional)"
                  value={kop.studentIdentityDefaults?.kelas || ""}
                  onChange={(e) =>
                    updateKopHeader({
                      studentIdentityDefaults: {
                        ...kop.studentIdentityDefaults,
                        kelas: e.target.value,
                      },
                    })
                  }
                />
                <input
                  className="w-full px-3 py-2 rounded-lg border border-orange-300 focus:border-orange-500 outline-none text-xs"
                  placeholder="Nilai (opsional)"
                  value={kop.studentIdentityDefaults?.nilai || ""}
                  onChange={(e) =>
                    updateKopHeader({
                      studentIdentityDefaults: {
                        ...kop.studentIdentityDefaults,
                        nilai: e.target.value,
                      },
                    })
                  }
                />
              </div>
            )}
          </div>
        </div>
      )}

      {/* A4 Preview Area */}
      <div 
        ref={previewRef}
        className={cn(
          "bg-white mx-auto w-full max-w-[210mm] print:shadow-none print:border-none print:rounded-none print:p-0 print:min-h-0",
          isExportingPdf
            ? "p-0 border-none rounded-none shadow-none min-h-0"
            : "shadow-sm p-6 sm:p-10 min-h-[297mm] border border-gray-200 rounded-xl"
        )}
        id="a4-preview"
      >
        {/* Header / Kop Soal Resmi 3 Kolom */}
        <div className="pdf-avoid-break mb-4 space-y-2.5">
          <div className="grid grid-cols-[64px_1fr_64px] sm:grid-cols-[84px_1fr_84px] items-center gap-3 pb-2.5 border-b-4 border-double border-black">
            {/* Logo Kiri: Instansi / Dinas / Yayasan */}
            <div className="flex items-center justify-center min-h-[64px]">
              {kop.leftLogo && (
                <img
                  src={kop.leftLogo}
                  alt="Logo Instansi"
                  className="max-h-20 max-w-20 w-auto h-auto object-contain"
                />
              )}
            </div>

            {/* Teks Kop Tengah */}
            <div className="text-center space-y-0.5 min-w-0">
              {kop.institutionName && (
                <p className="text-xs sm:text-sm font-bold uppercase tracking-wide text-gray-800">
                  {kop.institutionName}
                </p>
              )}
              <h1 className="text-xl sm:text-2xl font-bold uppercase tracking-tight text-black leading-tight">
                {result.input.schoolName}
              </h1>
              {kop.schoolAddress && (
                <p className="text-[11px] text-gray-600 leading-snug">
                  {kop.schoolAddress}
                </p>
              )}
              <p className="text-xs sm:text-sm font-bold uppercase text-black pt-1.5">
                {kop.examTitle || "Ujian Akhir Semester / Penilaian Harian"}
              </p>
              <p className="text-xs italic text-gray-700">
                {kop.academicYear || "Tahun Pelajaran 2026/2027"}
              </p>
            </div>

            {/* Logo Kanan: Sekolah */}
            <div className="flex items-center justify-center min-h-[64px]">
              {kop.rightLogo && (
                <img
                  src={kop.rightLogo}
                  alt="Logo Sekolah"
                  className="max-h-20 max-w-20 w-auto h-auto object-contain"
                />
              )}
            </div>
          </div>

          {/* Tabel Identitas Ujian Otomatis & Isian Identitas Siswa */}
          <table className="w-full border-collapse border border-black text-xs sm:text-sm">
            <tbody>
              <tr>
                <td className="border border-black px-3 py-1.5 w-1/2 align-middle">
                  <span className="font-bold inline-block w-32">Mata Pelajaran</span>
                  <span>: {result.input.subject}</span>
                </td>
                {kop.showStudentIdentity !== false ? (
                  <td className="border border-black px-3 py-1.5 w-1/2 align-middle">
                    <span className="font-bold inline-block w-32">Nama Lengkap</span>
                    <span>: {kop.studentIdentityDefaults?.namaLengkap || "............................................"}</span>
                  </td>
                ) : (
                  <td className="border border-black px-3 py-1.5 w-1/2 align-middle">
                    <span className="font-bold inline-block w-32">Tanggal Ujian</span>
                    <span>: {formatIndonesianDate(result.input.examDate) || result.input.teacherName || "-"}</span>
                  </td>
                )}
              </tr>
              <tr>
                <td className="border border-black px-3 py-1.5 align-middle">
                  <span className="font-bold inline-block w-32">Waktu Pengerjaan</span>
                  <span>: {kop.examDuration || "90 Menit"}</span>
                </td>
                {kop.showStudentIdentity !== false ? (
                  <td className="border border-black px-3 py-1.5 align-middle">
                    <span className="font-bold inline-block w-32">NISN / No. Absen</span>
                    <span>: {kop.studentIdentityDefaults?.nisn || "............................................"}</span>
                  </td>
                ) : (
                  <td className="border border-black px-3 py-1.5 align-middle">
                    <span className="font-bold inline-block w-32">Kelas / Fase</span>
                    <span>: {result.input.className} / {result.input.phase}</span>
                  </td>
                )}
              </tr>
              <tr>
                <td className="border border-black px-3 py-1.5 align-middle">
                  <span className="font-bold inline-block w-32">Tanggal Ujian</span>
                  <span>: {formatIndonesianDate(result.input.examDate) || result.input.teacherName || "-"}</span>
                </td>
                {kop.showStudentIdentity !== false ? (
                  <td className="border border-black px-3 py-1.5 align-middle">
                    <span className="font-bold inline-block w-32">Kelas</span>
                    <span>: {kop.studentIdentityDefaults?.kelas || "............................................"}</span>
                  </td>
                ) : (
                  <td className="border border-black px-3 py-1.5 align-middle">
                    <span className="font-bold inline-block w-32">Kurikulum</span>
                    <span className="capitalize">: {result.input.curriculum}</span>
                  </td>
                )}
              </tr>
              <tr>
                <td className="border border-black px-3 py-1.5 align-middle">
                  <span className="font-bold inline-block w-32">Kurikulum / Topik</span>
                  <span className="capitalize">: {result.input.curriculum} · {result.input.topic}</span>
                </td>
                {kop.showStudentIdentity !== false ? (
                  <td className="border border-black px-3 py-1.5 align-middle">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <span className="font-bold inline-block w-32">Nilai</span>
                        <span>: {kop.studentIdentityDefaults?.nilai || ""}</span>
                      </div>
                      {!kop.studentIdentityDefaults?.nilai && (
                        <span className="inline-block w-20 h-6 border border-black bg-gray-50" />
                      )}
                    </div>
                  </td>
                ) : (
                  <td className="border border-black px-3 py-1.5 align-middle">
                    <span className="font-bold inline-block w-32">Topik</span>
                    <span>: {result.input.topic}</span>
                  </td>
                )}
              </tr>
            </tbody>
          </table>
        </div>

        {/* Content Based on Tab */}
        <div className="space-y-4">
          {activeTab === "soal" && (
            <div className="space-y-2">
              <div className="pdf-avoid-break flex items-center justify-between border-b border-gray-300 pb-1.5 mb-1">
                <h2 className="text-base font-bold leading-tight">I. SOAL UJIAN</h2>
                {!isExportingPdf && (
                  <button 
                    onClick={handleAddQuestion}
                    className="export-hidden flex items-center gap-1 text-xs bg-green-500 text-white px-3 py-1.5 rounded-lg hover:bg-green-600 transition-all print:hidden"
                  >
                    <Plus className="w-3 h-3" /> Tambah Soal
                  </button>
                )}
              </div>
              {result.questions.map((q, index) => (
                <div
                  key={q.id}
                  className={cn(
                    "pdf-avoid-break group relative transition-all",
                    isExportingPdf
                      ? "py-1 px-0"
                      : "py-1.5 px-2 hover:bg-gray-50 rounded-lg print:p-0 print:hover:bg-transparent"
                  )}
                >
                  <div className="flex gap-2.5 items-start">
                    <span className="font-bold text-gray-900 text-[13px] leading-[1.2] min-w-[20px]">
                      {index + 1}.
                    </span>
                    <div className="flex-1 space-y-1 min-w-0">
                      {editingId === q.id && !isExportingPdf ? (
                        <textarea
                          autoFocus
                          className="export-hidden w-full p-2 border border-orange-500 rounded-lg outline-none text-sm print:hidden"
                          value={q.text}
                          onChange={(e) => handleEditQuestion(q.id, e.target.value)}
                          onBlur={() => setEditingId(null)}
                        />
                      ) : (
                        <div className="space-y-1.5">
                          <p className="text-gray-900 text-[13px] leading-[1.2] whitespace-pre-wrap">
                            {q.text}
                          </p>
                          {q.image && (
                            <div className="max-w-xs py-1">
                              <img src={q.image} alt="Soal" className="rounded border border-gray-200 max-h-48 w-auto object-contain" referrerPolicy="no-referrer" />
                            </div>
                          )}
                        </div>
                      )}
                      
                      {q.options && q.options.length > 0 && (
                        <div
                          className={cn(
                            "grid pt-0.5",
                            editingOptionsId === q.id && !isExportingPdf
                              ? "grid-cols-1 sm:grid-cols-2 gap-2"
                              : getOptionsGridClass(q.options)
                          )}
                        >
                          {q.options.map((opt, i) => (
                            <div key={i} className="flex gap-1.5 text-[12.5px] leading-[1.2] text-gray-800 items-start">
                              <span className="font-bold shrink-0">{String.fromCharCode(97 + i)}.</span>
                              {editingOptionsId === q.id && !isExportingPdf ? (
                                <input
                                  className="export-hidden flex-1 p-1 border border-orange-300 rounded outline-none text-xs print:hidden"
                                  value={opt}
                                  onChange={(e) => handleEditOption(q.id, i, e.target.value)}
                                />
                              ) : (
                                <span className="min-w-0 break-words">{cleanOptionText(opt)}</span>
                              )}
                            </div>
                          ))}
                        </div>
                      )}

                      {/* Question Actions (Hidden in Print & PDF Export) */}
                      {!isExportingPdf && (
                        <div className="export-hidden flex flex-wrap items-center gap-1.5 pt-2 border-t border-gray-100 mt-1.5 print:hidden transition-all">
                          <button 
                            type="button"
                            onClick={() => setEditingId(editingId === q.id ? null : q.id)} 
                            className={cn(
                              "flex items-center gap-1 text-[10px] font-bold px-2 py-1 rounded-md transition-all border",
                              editingId === q.id 
                                ? "bg-blue-600 text-white border-blue-600" 
                                : "text-blue-600 bg-white border-blue-200 hover:bg-blue-50"
                            )}
                            title="Edit Teks Soal"
                          >
                            <Edit3 className="w-3 h-3" /> {editingId === q.id ? "Selesai" : "Edit Soal"}
                          </button>
                          
                          {q.options && (
                            <button 
                              type="button"
                              onClick={() => setEditingOptionsId(editingOptionsId === q.id ? null : q.id)} 
                              className={cn(
                                "flex items-center gap-1 text-[10px] font-bold px-2 py-1 rounded-md transition-all border",
                                editingOptionsId === q.id 
                                  ? "bg-purple-600 text-white border-purple-600" 
                                  : "text-purple-600 bg-white border-purple-200 hover:bg-purple-50"
                              )}
                              title="Edit Pilihan Jawaban"
                            >
                              <Edit3 className="w-3 h-3" /> {editingOptionsId === q.id ? "Selesai" : "Edit Opsi"}
                            </button>
                          )}

                          <button 
                            type="button"
                            onClick={() => setEditingAnswerId(editingAnswerId === q.id ? null : q.id)} 
                            className={cn(
                              "flex items-center gap-1 text-[10px] font-bold px-2 py-1 rounded-md transition-all border",
                              editingAnswerId === q.id 
                                ? "bg-orange-600 text-white border-orange-600" 
                                : "text-orange-600 bg-white border-orange-200 hover:bg-orange-50"
                            )}
                            title="Edit Kunci Jawaban"
                          >
                            <Edit3 className="w-3 h-3" /> {editingAnswerId === q.id ? "Selesai" : "Edit Kunci"}
                          </button>

                          <button 
                            type="button"
                            onClick={() => handleAddImage(q.id)} 
                            className="flex items-center gap-1 text-[10px] font-bold text-emerald-600 bg-white border border-emerald-200 hover:bg-emerald-50 px-2 py-1 rounded-md transition-all"
                            title="Tambah/Ganti Gambar"
                          >
                            <ImageIcon className="w-3 h-3" /> {q.image ? "Ganti Gambar" : "Tambah Gambar"}
                          </button>

                          {q.image && (
                            <button 
                              type="button"
                              onClick={() => handleRemoveImage(q.id)} 
                              className="flex items-center gap-1 text-[10px] font-bold text-red-600 bg-white border border-red-200 hover:bg-red-50 px-2 py-1 rounded-md transition-all"
                              title="Hapus Gambar"
                            >
                              <Trash2 className="w-3 h-3" /> Hapus Gambar
                            </button>
                          )}

                          <button 
                            type="button"
                            onClick={() => handleDeleteQuestion(index)} 
                            className="flex items-center gap-1 text-[10px] font-bold text-red-600 bg-white border border-red-200 hover:bg-red-50 px-2 py-1 rounded-md transition-all"
                            title="Hapus Soal Ini"
                          >
                            <Trash2 className="w-3 h-3" /> Hapus Soal
                          </button>
                          
                          <button 
                            type="button"
                            onClick={handleAddQuestion} 
                            className="flex items-center gap-1 text-[10px] font-bold text-green-600 bg-white border border-green-200 hover:bg-green-50 px-2 py-1 rounded-md transition-all"
                            title="Tambah Soal Baru"
                          >
                            <Plus className="w-3 h-3" /> Tambah Soal
                          </button>
                        </div>
                      )}

                      {editingAnswerId === q.id && !isExportingPdf && (
                        <div className="export-hidden mt-2 p-3 bg-orange-50 rounded-lg border border-orange-100 print:hidden">
                          <label className="text-[10px] font-bold text-orange-700 block mb-1 uppercase tracking-wider">Kunci Jawaban & Penjelasan:</label>
                          <div className="space-y-2">
                            <input
                              autoFocus
                              className="w-full p-2 border border-orange-300 rounded-lg outline-none text-sm"
                              value={q.correctAnswer}
                              onChange={(e) => handleEditAnswer(q.id, e.target.value)}
                              placeholder="Kunci Jawaban (Contoh: a)"
                            />
                            <textarea
                              className="w-full p-2 border border-orange-200 rounded-lg outline-none text-xs h-16"
                              placeholder="Penjelasan (Opsional)"
                              value={result.kunciJawaban[index]?.penjelasan || ""}
                              onChange={(e) => {
                                const newKunci = [...result.kunciJawaban];
                                newKunci[index] = { ...newKunci[index], penjelasan: e.target.value };
                                onUpdate({ ...result, kunciJawaban: newKunci });
                              }}
                            />
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}

          {activeTab === "kunci" && (
            <div className="space-y-3">
              <h2 className="pdf-avoid-break text-base font-bold border-b border-gray-300 pb-1.5 uppercase">V. Kunci Jawaban & Pembahasan</h2>
              <div className="space-y-2.5">
                {result.kunciJawaban.map((item, index) => {
                  const question = result.questions[index];
                  return (
                    <div key={item.no} className="pdf-avoid-break p-3 bg-white rounded-xl border border-gray-200">
                      <div className="flex items-start gap-3">
                        <span className="flex-shrink-0 w-7 h-7 bg-green-600 text-white rounded-lg flex items-center justify-center font-bold text-xs">
                          {item.no}
                        </span>
                        <div className="flex-1 space-y-1.5 leading-[1.2]">
                          {question?.text && (
                            <p className="text-xs text-gray-600 line-clamp-2 italic">"{question.text}"</p>
                          )}
                          
                          <div className="flex items-center gap-2">
                            <span className="px-1.5 py-0.5 bg-green-100 text-green-700 rounded text-[10px] font-bold uppercase">Kunci</span>
                            <p className="font-bold text-gray-900 text-sm">{item.jawaban}</p>
                          </div>

                          {item.penjelasan && (
                            <div className="bg-orange-50/50 p-2 rounded-lg border border-orange-100">
                              <p className="text-xs text-gray-700 leading-[1.25]">{item.penjelasan}</p>
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {activeTab === "kisi" && (
            <div className="space-y-3">
              <h2 className="pdf-avoid-break text-base font-bold border-b border-gray-300 pb-1.5">II. KISI-KISI SOAL</h2>
              <table className="w-full border-collapse border border-black text-xs leading-[1.2]">
                <thead>
                  <tr className="bg-gray-100">
                    <th className="border border-black p-1.5 w-8">No</th>
                    <th className="border border-black p-1.5">Kompetensi Dasar</th>
                    <th className="border border-black p-1.5">Materi</th>
                    <th className="border border-black p-1.5">Indikator Soal</th>
                    <th className="border border-black p-1.5 w-12">Level</th>
                    <th className="border border-black p-1.5">Bentuk</th>
                    <th className="border border-black p-1.5 w-8">No Soal</th>
                  </tr>
                </thead>
                <tbody>
                  {result.kisiKisi.map((item, i) => (
                    <tr key={i} className="pdf-avoid-break">
                      <td className="border border-black p-1.5 text-center">{item.no}</td>
                      <td className="border border-black p-1.5">{item.kompetensiDasar}</td>
                      <td className="border border-black p-1.5">{item.materi}</td>
                      <td className="border border-black p-1.5">{item.indikatorSoal}</td>
                      <td className="border border-black p-1.5 text-center uppercase">{item.levelKognitif}</td>
                      <td className="border border-black p-1.5 capitalize">{item.bentukSoal}</td>
                      <td className="border border-black p-1.5 text-center">{item.nomorSoal}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {activeTab === "rubrik" && (
            <div className="space-y-3">
              <h2 className="pdf-avoid-break text-base font-bold border-b border-gray-300 pb-1.5">III. RUBRIK PENILAIAN</h2>
              <div className="space-y-4">
                {result.questions.map((q, qIdx) => {
                  const items = result.rubrik.filter(r => r.noSoal === qIdx + 1);
                  if (items.length === 0) return null;
                  
                  return (
                    <div key={qIdx} className="pdf-avoid-break space-y-1.5">
                      <h3 className="text-xs font-bold bg-gray-50 px-2.5 py-1.5 border border-gray-300 rounded text-gray-900 tabular-nums">
                        Soal Nomor {qIdx + 1}
                      </h3>
                      <table className="w-full border-collapse border border-black text-xs leading-[1.2]">
                        <thead>
                          <tr className="bg-gray-100">
                            <th className="border border-black p-1.5 w-32">Aspek Penilaian</th>
                            <th className="border border-black p-1.5">Kriteria Skor</th>
                            <th className="border border-black p-1.5 w-16">Skor</th>
                          </tr>
                        </thead>
                        <tbody>
                          {items.map((item, i) => (
                            <tr key={i}>
                              <td className="border border-black p-1.5 font-bold">{item.aspek}</td>
                              <td className="border border-black p-1.5">{item.kriteria}</td>
                              <td className="border border-black p-1.5 text-center">{item.skor}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {activeTab === "kartu" && (
            <div className="space-y-4">
              <h2 className="pdf-avoid-break text-base font-bold border-b border-gray-300 pb-1.5 uppercase">IV. Kartu Soal</h2>
              <div className="grid grid-cols-1 gap-4">
                {result.kartuSoal.map((item, i) => (
                  <div key={i} className="pdf-avoid-break bg-white border-2 border-black overflow-hidden">
                    {/* Header Kartu Soal */}
                    <div className="bg-gray-100 border-b-2 border-black p-2 text-center">
                      <h3 className="font-bold text-xs uppercase tracking-tight">KARTU SOAL NOMOR {i + 1}</h3>
                    </div>

                    <div className="p-0">
                      <table className="w-full border-collapse text-[11px] leading-[1.2]">
                        <tbody>
                          <tr>
                            <td className="border-b border-r border-black p-1.5 font-bold w-1/3 bg-gray-50">Kompetensi Dasar / CP</td>
                            <td className="border-b border-black p-1.5">{item.kompetensiDasar}</td>
                          </tr>
                          <tr>
                            <td className="border-b border-r border-black p-1.5 font-bold bg-gray-50">Materi</td>
                            <td className="border-b border-black p-1.5">{item.materi}</td>
                          </tr>
                          <tr>
                            <td className="border-b border-r border-black p-1.5 font-bold bg-gray-50">Indikator Soal</td>
                            <td className="border-b border-black p-1.5">{item.indikatorSoal}</td>
                          </tr>
                          <tr>
                            <td className="border-b border-r border-black p-1.5 font-bold bg-gray-50">Level Kognitif</td>
                            <td className="border-b border-black p-1.5 uppercase">{item.levelKognitif}</td>
                          </tr>
                        </tbody>
                      </table>

                      <div className="p-3 space-y-2">
                        <div className="space-y-1">
                          <p className="text-[10px] font-bold uppercase tracking-wider text-gray-500">Butir Soal:</p>
                          <div className="text-xs leading-[1.25] text-gray-900 whitespace-pre-wrap">
                            {item.soal}
                          </div>
                        </div>

                        <div className="pt-2 border-t border-dashed border-gray-300">
                          <div className="flex items-center gap-1.5 mb-1 text-green-700">
                            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                            <p className="text-[10px] font-bold uppercase tracking-wider">Kunci Jawaban:</p>
                          </div>
                          <div className="bg-green-50 p-2 rounded border border-green-200 text-xs font-bold text-green-900">
                            {item.kunciJawaban}
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Footer in Print */}
        <div className="mt-12 pt-8 border-t border-gray-200 text-center text-[10px] text-gray-400 hidden print:block">
          @supersoalpintar2026 - Achmad Firmansyah
        </div>
      </div>
    </div>
  );
}

// Helper for Kisi-kisi icon (missing in lucide-react default list above)
function ListChecks(props: any) {
  return (
    <svg
      {...props}
      xmlns="http://www.w3.org/2000/svg"
      width="24"
      height="24"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="m3 17 2 2 4-4" />
      <path d="m3 7 2 2 4-4" />
      <path d="M13 6h8" />
      <path d="M13 12h8" />
      <path d="M13 18h8" />
    </svg>
  );
}
