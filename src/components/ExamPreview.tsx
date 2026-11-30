import React, { useState, useRef } from "react";
import { 
  Printer, FileDown, Edit3, Trash2, Plus, 
  Image as ImageIcon, CheckCircle2, AlertCircle, 
  FileText, FileBadge, Upload, X
} from "lucide-react";
import { ExamResult, KopHeaderConfig, Question } from "../types";
import { cn, formatExamDate, processLogoImage, stripOptionPrefix } from "../lib/utils";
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
  VerticalAlign
} from "docx";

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

  const updateKopHeader = (patch: Partial<KopHeaderConfig>, schoolNameOverride?: string) => {
    const updatedKop: KopHeaderConfig = {
      ...kop,
      ...patch,
    };
    onUpdate({
      ...result,
      input: {
        ...result.input,
        ...(schoolNameOverride !== undefined ? { schoolName: schoolNameOverride } : {}),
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
    input.onchange = async (e: Event) => {
      const target = e.target as HTMLInputElement;
      const file = target.files?.[0];
      if (!file) return;
      try {
        const compressedImage = await processLogoImage(file, 900);
        const updatedQuestions = result.questions.map((q) =>
          q.id === id ? { ...q, image: compressedImage } : q
        );
        onUpdate({ ...result, questions: updatedQuestions });
        onNotify?.("Gambar soal berhasil ditambahkan.", "success");
      } catch {
        onNotify?.("Gagal memproses gambar soal.", "error");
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
    // Clear editing states before export
    setEditingId(null);
    setEditingAnswerId(null);
    setEditingOptionsId(null);
    
    // Wait for potential re-renders and clearing of editing states
    await new Promise(resolve => setTimeout(resolve, 300));
    window.print();
  };

  const handleExportPDF = async () => {
    if (!previewRef.current || isExportingPdf) return;
    setIsExportingPdf(true);

    // Clear editing states before export
    setEditingId(null);
    setEditingAnswerId(null);
    setEditingOptionsId(null);

    // Wait for potential re-renders and clearing of editing states
    await new Promise(resolve => setTimeout(resolve, 300));

    try {
      const canvas = await html2canvas(previewRef.current, { 
        scale: 2,
        useCORS: true,
        logging: false,
        backgroundColor: "#ffffff",
        onclone: (clonedDoc) => {
          clonedDoc
            .querySelectorAll('[data-pdf-hide="true"], .print\\:hidden')
            .forEach((node) => {
              (node as HTMLElement).style.display = "none";
            });

          const view = clonedDoc.defaultView || window;
          // Fix for html2canvas not supporting oklch colors (Tailwind v4 default)
          const allElements = Array.from(clonedDoc.getElementsByTagName("*")) as HTMLElement[];
          allElements.forEach(el => {
            const style = view.getComputedStyle(el);
            
            if (style.color.includes("oklch")) {
              el.style.color = "rgb(0, 0, 0)";
            } else {
              el.style.color = style.color;
            }
            if (style.backgroundColor.includes("oklch")) {
              el.style.backgroundColor = "rgb(255, 255, 255)";
            } else {
              el.style.backgroundColor = style.backgroundColor;
            }
            if (style.borderColor.includes("oklch")) {
              el.style.borderColor = "rgb(200, 200, 200)";
            } else {
              el.style.borderColor = style.borderColor;
            }
            if (style.boxShadow.includes("oklch")) {
              el.style.boxShadow = "none";
            }
          });

          const clonedPreview = clonedDoc.getElementById("a4-preview");
          if (clonedPreview) {
            clonedPreview.style.border = "none";
            clonedPreview.style.borderRadius = "0";
            clonedPreview.style.boxShadow = "none";
            clonedPreview.style.width = "210mm";
            clonedPreview.style.maxWidth = "210mm";
            clonedPreview.style.minHeight = "auto";
            clonedPreview.style.padding = "14mm 16mm";
          }
        }
      });
      
      const imgData = canvas.toDataURL("image/jpeg", 0.95);
      const pdf = new jsPDF("p", "mm", "a4");
      const pdfWidth = pdf.internal.pageSize.getWidth();
      const pdfHeight = pdf.internal.pageSize.getHeight();
      
      const imgProps = pdf.getImageProperties(imgData);
      const imgWidth = pdfWidth;
      const imgHeight = (imgProps.height * imgWidth) / imgProps.width;
      
      // Handle multi-page PDF if content exceeds one A4 page (with 2mm tolerance)
      let heightLeft = imgHeight;
      let position = 0;
      
      pdf.addImage(imgData, "JPEG", 0, position, imgWidth, imgHeight);
      heightLeft -= pdfHeight;
      
      while (heightLeft > 2) {
        position = heightLeft - imgHeight;
        pdf.addPage();
        pdf.addImage(imgData, "JPEG", 0, position, imgWidth, imgHeight);
        heightLeft -= pdfHeight;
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

      const thinBlackBorder = { style: BorderStyle.SINGLE, size: 4, color: "000000" };
      const identityCellBorders = {
        top: thinBlackBorder,
        bottom: thinBlackBorder,
        left: thinBlackBorder,
        right: thinBlackBorder,
      };

      const makeIdentityLabelCell = (label: string, widthPct: number) =>
        new TableCell({
          width: { size: widthPct, type: WidthType.PERCENTAGE },
          borders: identityCellBorders,
          shading: { fill: "F3F4F6" },
          margins: { top: 45, bottom: 45, left: 90, right: 90 },
          verticalAlign: VerticalAlign.CENTER,
          children: [
            new Paragraph({
              spacing: { line: 240, before: 0, after: 0 },
              children: [new TextRun({ text: label, bold: true, size: 19 })],
            }),
          ],
        });

      const makeIdentityValueCell = (value: string, widthPct: number) =>
        new TableCell({
          width: { size: widthPct, type: WidthType.PERCENTAGE },
          borders: identityCellBorders,
          margins: { top: 45, bottom: 45, left: 90, right: 90 },
          verticalAlign: VerticalAlign.CENTER,
          children: [
            new Paragraph({
              spacing: { line: 240, before: 0, after: 0 },
              children: [new TextRun({ text: value, size: 19 })],
            }),
          ],
        });

      const identityTable = new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        rows: [
          new TableRow({
            children: [
              makeIdentityLabelCell("Mata Pelajaran", 19),
              makeIdentityValueCell(result.input.subject || "-", 31),
              makeIdentityLabelCell("Nama Lengkap Siswa", 20),
              makeIdentityValueCell("........................................", 30),
            ],
          }),
          new TableRow({
            children: [
              makeIdentityLabelCell("Tanggal Ujian", 19),
              makeIdentityValueCell(formatExamDate(result.input.examDate), 31),
              makeIdentityLabelCell("NISN / Absen", 20),
              makeIdentityValueCell("........................................", 30),
            ],
          }),
          new TableRow({
            children: [
              makeIdentityLabelCell("Waktu", 19),
              makeIdentityValueCell(kop.examDuration || "90 Menit", 31),
              makeIdentityLabelCell("Kelas", 20),
              makeIdentityValueCell(result.input.className || "-", 30),
            ],
          }),
          new TableRow({
            children: [
              makeIdentityLabelCell("Kurikulum / Materi", 19),
              makeIdentityValueCell(`${result.input.curriculum} / ${result.input.topic}`, 31),
              makeIdentityLabelCell("Nilai", 20),
              makeIdentityValueCell("", 30),
            ],
          }),
        ],
      });

      let children: any[] = [
        kopTable,
        new Paragraph({ spacing: { before: 80, after: 0 }, children: [] }),
        identityTable,
        new Paragraph({ spacing: { before: 0, after: 160 }, children: [] }),
      ];

      if (activeTab === "soal") {
        children.push(
          new Paragraph({
            children: [new TextRun({ text: "I. SOAL UJIAN", bold: true, size: 24 })],
            spacing: { line: 240, after: 120 },
          }),
          ...result.questions.flatMap((q, i) => {
            const questionBlocks: any[] = [
              new Paragraph({
                children: [
                  new TextRun({ text: `${i + 1}. ${q.text}`, size: 22 }),
                ],
                spacing: { line: 240, before: 90, after: 30 },
              }),
            ];

            // Add image if exists
            if (q.image) {
              try {
                const imageBytes = base64ToUint8Array(q.image);
                questionBlocks.push(
                  new Paragraph({
                    children: [
                      new ImageRun({
                        data: imageBytes,
                        transformation: {
                          width: 360,
                          height: 220,
                        },
                      } as any),
                    ],
                    alignment: AlignmentType.CENTER,
                    spacing: { before: 80, after: 80 },
                  })
                );
              } catch (e) {
                console.error("Failed to add image to Word:", e);
              }
            }

            // Add options with lowercase labels (a, b, c, d) and paper-saving side-by-side layout
            if (q.options && q.options.length > 0) {
              const cleanedOpts = q.options.map((opt) => stripOptionPrefix(opt));
              const maxOptLen = Math.max(...cleanedOpts.map((o) => o.length), 0);

              if (cleanedOpts.length <= 5 && maxOptLen <= 18) {
                const optWidth = Math.floor(96 / cleanedOpts.length);
                const spacerWidth = 100 - optWidth * cleanedOpts.length;
                questionBlocks.push(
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
                    rows: [
                      new TableRow({
                        children: [
                          new TableCell({
                            width: { size: spacerWidth, type: WidthType.PERCENTAGE },
                            borders: borderlessCellBorders,
                            children: [new Paragraph({ spacing: { line: 240, before: 0, after: 0 }, children: [] })],
                          }),
                          ...cleanedOpts.map((opt, optIdx) =>
                            new TableCell({
                              width: { size: optWidth, type: WidthType.PERCENTAGE },
                              borders: borderlessCellBorders,
                              margins: { top: 10, bottom: 20, left: 20, right: 40 },
                              children: [
                                new Paragraph({
                                  spacing: { line: 240, before: 0, after: 0 },
                                  children: [
                                    new TextRun({ text: `${String.fromCharCode(97 + optIdx)}. `, bold: true, size: 21 }),
                                    new TextRun({ text: opt, size: 21 }),
                                  ],
                                }),
                              ],
                            })
                          ),
                        ],
                      }),
                    ],
                  })
                );
              } else if (maxOptLen <= 42) {
                const pairRows: TableRow[] = [];
                for (let idx = 0; idx < cleanedOpts.length; idx += 2) {
                  const leftOpt = cleanedOpts[idx];
                  const rightOpt = cleanedOpts[idx + 1];
                  pairRows.push(
                    new TableRow({
                      children: [
                        new TableCell({
                          width: { size: 4, type: WidthType.PERCENTAGE },
                          borders: borderlessCellBorders,
                          children: [new Paragraph({ spacing: { line: 240, before: 0, after: 0 }, children: [] })],
                        }),
                        new TableCell({
                          width: { size: 48, type: WidthType.PERCENTAGE },
                          borders: borderlessCellBorders,
                          margins: { top: 10, bottom: 15, left: 20, right: 60 },
                          children: [
                            new Paragraph({
                              spacing: { line: 240, before: 0, after: 0 },
                              children: [
                                new TextRun({ text: `${String.fromCharCode(97 + idx)}. `, bold: true, size: 21 }),
                                new TextRun({ text: leftOpt, size: 21 }),
                              ],
                            }),
                          ],
                        }),
                        new TableCell({
                          width: { size: 48, type: WidthType.PERCENTAGE },
                          borders: borderlessCellBorders,
                          margins: { top: 10, bottom: 15, left: 20, right: 40 },
                          children: rightOpt !== undefined
                            ? [
                                new Paragraph({
                                  spacing: { line: 240, before: 0, after: 0 },
                                  children: [
                                    new TextRun({ text: `${String.fromCharCode(97 + idx + 1)}. `, bold: true, size: 21 }),
                                    new TextRun({ text: rightOpt, size: 21 }),
                                  ],
                                }),
                              ]
                            : [new Paragraph({ spacing: { line: 240, before: 0, after: 0 }, children: [] })],
                        }),
                      ],
                    })
                  );
                }
                questionBlocks.push(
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
                    rows: pairRows,
                  })
                );
              } else {
                cleanedOpts.forEach((opt, optIdx) => {
                  questionBlocks.push(
                    new Paragraph({
                      children: [
                        new TextRun({ text: `${String.fromCharCode(97 + optIdx)}. `, bold: true, size: 21 }),
                        new TextRun({ text: opt, size: 21 }),
                      ],
                      indent: { left: 360 },
                      spacing: { line: 240, before: 0, after: 15 },
                    })
                  );
                });
              }
            }

            return questionBlocks;
          })
        );
      } else if (activeTab === "kisi") {
        children.push(
          new Paragraph({
            children: [new TextRun({ text: "II. KISI-KISI SOAL", bold: true, size: 28 })],
            spacing: { after: 200 },
          }),
          new Table({
            width: { size: 100, type: WidthType.PERCENTAGE },
            rows: [
              new TableRow({
                children: ["No", "Kompetensi Dasar", "Materi", "Indikator", "Level", "Bentuk", "No Soal"].map(text => 
                  new TableCell({ children: [new Paragraph({ children: [new TextRun({ text, bold: true, size: 18 })] })] })
                ),
              }),
              ...result.kisiKisi.map(item => new TableRow({
                children: [
                  item.no.toString(),
                  item.kompetensiDasar,
                  item.materi,
                  item.indikatorSoal,
                  item.levelKognitif.toUpperCase(),
                  item.bentukSoal,
                  item.nomorSoal.toString()
                ].map(text => new TableCell({ children: [new Paragraph({ children: [new TextRun({ text, size: 18 })] })] })),
              })),
            ],
          })
        );
      } else if (activeTab === "rubrik") {
        const groupedRubrik = result.questions.map(q => ({
          questionNo: result.questions.indexOf(q) + 1,
          items: result.rubrik.filter(r => r.noSoal === result.questions.indexOf(q) + 1)
        }));

        children.push(
          new Paragraph({
            children: [new TextRun({ text: "III. RUBRIK PENILAIAN", bold: true, size: 28 })],
            spacing: { after: 200 },
          }),
          ...groupedRubrik.flatMap(group => [
            new Paragraph({
              children: [new TextRun({ text: `Soal Nomor ${group.questionNo}`, bold: true, size: 22 })],
              spacing: { before: 200, after: 100 },
            }),
            new Table({
              width: { size: 100, type: WidthType.PERCENTAGE },
              rows: [
                new TableRow({
                  children: ["Aspek Penilaian", "Kriteria Skor", "Skor"].map(text => 
                    new TableCell({ children: [new Paragraph({ children: [new TextRun({ text, bold: true, size: 18 })] })] })
                  ),
                }),
                ...group.items.map(item => new TableRow({
                  children: [
                    item.aspek,
                    item.kriteria,
                    item.skor.toString()
                  ].map(text => new TableCell({ children: [new Paragraph({ children: [new TextRun({ text, size: 18 })] })] })),
                })),
              ],
            })
          ])
        );
      } else if (activeTab === "kartu") {
        children.push(
          new Paragraph({
            children: [new TextRun({ text: "IV. KARTU SOAL", bold: true, size: 28 })],
            spacing: { after: 200 },
          }),
          ...result.kartuSoal.flatMap(item => [
            new Paragraph({
              children: [new TextRun({ text: `Materi: ${item.materi} | Level: ${item.levelKognitif.toUpperCase()}`, bold: true, size: 20 })],
              spacing: { before: 200 },
            }),
            new Paragraph({ children: [new TextRun({ text: `Indikator: ${item.indikatorSoal}`, italics: true, size: 18 })] }),
            new Paragraph({ children: [new TextRun({ text: `Soal: ${item.soal}`, size: 22 })] }),
            new Paragraph({ children: [new TextRun({ text: `Kunci: ${item.kunciJawaban}`, bold: true, color: "008000", size: 20 })] }),
            new Paragraph({ children: [new TextRun({ text: "--------------------------------------------------", size: 18 })] }),
          ])
        );
      } else if (activeTab === "kunci") {
        children.push(
          new Paragraph({
            children: [new TextRun({ text: "V. KUNCI JAWABAN", bold: true, size: 28 })],
            spacing: { after: 200 },
          }),
          ...result.kunciJawaban.map(item => new Paragraph({
            children: [
              new TextRun({ text: `${item.no}. Jawaban: ${item.jawaban}`, bold: true, size: 22 }),
              new TextRun({ text: item.penjelasan ? `\nPenjelasan: ${item.penjelasan}` : "", size: 18 }),
            ],
            spacing: { before: 100 },
          }))
        );
      }

      const doc = new Document({
        sections: [{
          properties: {},
          children: children,
        }],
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
    <div className="space-y-6 pb-20">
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
            <div className="space-y-1 md:col-span-2">
              <label className="text-xs font-semibold text-slate-700">Alamat & Kontak Sekolah</label>
              <input
                className="w-full px-3 py-2 rounded-lg border border-orange-300 focus:border-orange-500 outline-none text-xs"
                placeholder="Jl. Pendidikan No. 10 · Telp. (021) 555-0192"
                value={kop.schoolAddress || ""}
                onChange={(e) => updateKopHeader({ schoolAddress: e.target.value })}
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
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 md:col-span-2">
              <div className="space-y-1">
                <label className="text-xs font-semibold text-slate-700">Tanggal Ujian</label>
                <input
                  type="date"
                  className="w-full px-3 py-2 rounded-lg border border-orange-300 focus:border-orange-500 outline-none text-xs font-mono tabular-nums"
                  value={result.input.examDate || ""}
                  onChange={(e) =>
                    onUpdate({
                      ...result,
                      input: { ...result.input, examDate: e.target.value },
                    })
                  }
                />
              </div>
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
                <label className="text-xs font-semibold text-slate-700">Alokasi Waktu</label>
                <input
                  className="w-full px-3 py-2 rounded-lg border border-orange-300 focus:border-orange-500 outline-none text-xs"
                  placeholder="90 Menit"
                  value={kop.examDuration || ""}
                  onChange={(e) => updateKopHeader({ examDuration: e.target.value })}
                />
              </div>
            </div>
          </div>
        </div>
      )}

      {/* A4 Preview Area */}
      <div 
        ref={previewRef}
        className="bg-white shadow-sm mx-auto p-6 sm:p-12 min-h-[297mm] w-full max-w-[210mm] border border-gray-200 rounded-xl print:shadow-none print:border-none print:rounded-none print:p-0"
        id="a4-preview"
      >
        {/* Header / Kop Soal Resmi 3 Kolom */}
        <div className="mb-5">
          <div className="grid grid-cols-[64px_1fr_64px] sm:grid-cols-[84px_1fr_84px] items-center gap-3 pb-3 border-b-4 border-double border-black">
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
              <p className="text-xs sm:text-sm font-bold uppercase text-black pt-1">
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

          {/* Tabel Identitas Ujian & Siswa di Bawah Kop */}
          <div className="mt-3">
            <table className="w-full border-collapse border border-black text-[11px] sm:text-xs text-gray-900">
              <tbody>
                <tr>
                  <td className="border border-gray-400 px-2.5 py-1 font-bold bg-gray-100 w-[19%]">
                    Mata Pelajaran
                  </td>
                  <td className="border border-gray-400 px-2.5 py-1 w-[31%]">
                    {result.input.subject}
                  </td>
                  <td className="border border-gray-400 px-2.5 py-1 font-bold bg-gray-100 w-[20%]">
                    Nama Lengkap Siswa
                  </td>
                  <td className="border border-gray-400 px-2.5 py-1 w-[30%] text-gray-400">
                    ........................................
                  </td>
                </tr>
                <tr>
                  <td className="border border-gray-400 px-2.5 py-1 font-bold bg-gray-100">
                    Tanggal Ujian
                  </td>
                  <td className="border border-gray-400 px-2.5 py-1 tabular-nums">
                    {formatExamDate(result.input.examDate)}
                  </td>
                  <td className="border border-gray-400 px-2.5 py-1 font-bold bg-gray-100">
                    NISN / Absen
                  </td>
                  <td className="border border-gray-400 px-2.5 py-1 text-gray-400">
                    ........................................
                  </td>
                </tr>
                <tr>
                  <td className="border border-gray-400 px-2.5 py-1 font-bold bg-gray-100">
                    Waktu
                  </td>
                  <td className="border border-gray-400 px-2.5 py-1">
                    {kop.examDuration || "90 Menit"}
                  </td>
                  <td className="border border-gray-400 px-2.5 py-1 font-bold bg-gray-100">
                    Kelas
                  </td>
                  <td className="border border-gray-400 px-2.5 py-1">
                    {result.input.className}
                  </td>
                </tr>
                <tr>
                  <td className="border border-gray-400 px-2.5 py-1 font-bold bg-gray-100">
                    Kurikulum / Materi
                  </td>
                  <td className="border border-gray-400 px-2.5 py-1 capitalize">
                    {result.input.curriculum} / {result.input.topic}
                  </td>
                  <td className="border border-gray-400 px-2.5 py-1 font-bold bg-gray-100">
                    Nilai
                  </td>
                  <td className="border border-gray-400 px-2.5 py-1" />
                </tr>
              </tbody>
            </table>
          </div>
        </div>

        {/* Content Based on Tab */}
        <div className="space-y-6">
          {activeTab === "soal" && (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between border-b border-gray-200 pb-1.5">
                <h2 className="text-base font-bold">I. SOAL UJIAN</h2>
                {!isExportingPdf && (
                  <button 
                    data-pdf-hide="true"
                    onClick={handleAddQuestion}
                    className="flex items-center gap-1 text-xs bg-green-500 text-white px-3 py-1.5 rounded-lg hover:bg-green-600 transition-all print:hidden"
                  >
                    <Plus className="w-3 h-3" /> Tambah Soal
                  </button>
                )}
              </div>
              {result.questions.map((q, index) => {
                const cleanedOptions = q.options ? q.options.map(stripOptionPrefix) : [];
                const maxOptLen = cleanedOptions.length
                  ? Math.max(...cleanedOptions.map((o) => o.length))
                  : 0;
                const optionLayoutClass =
                  editingOptionsId === q.id
                    ? "grid grid-cols-1 sm:grid-cols-2 gap-1.5 ml-0.5"
                    : cleanedOptions.length <= 5 && maxOptLen <= 18
                    ? "flex flex-wrap items-baseline gap-x-5 gap-y-0.5 ml-0.5"
                    : maxOptLen <= 42
                    ? "grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-0.5 ml-0.5"
                    : "grid grid-cols-1 gap-y-0.5 ml-0.5";

                return (
                <div key={q.id} className="group relative px-2 py-1.5 hover:bg-gray-50 rounded-lg transition-all">
                  <div className="flex gap-2.5 items-baseline">
                    <span className="font-bold text-sm text-gray-800 tabular-nums shrink-0 leading-[1.15]">
                      {index + 1}.
                    </span>
                    <div className="flex-1 min-w-0 space-y-1.5">
                      {editingId === q.id ? (
                        <textarea
                          autoFocus
                          className="w-full p-2 border border-orange-500 rounded-lg outline-none text-sm leading-[1.15]"
                          value={q.text}
                          onChange={(e) => handleEditQuestion(q.id, e.target.value)}
                          onBlur={() => setEditingId(null)}
                        />
                      ) : (
                        <div className="space-y-2">
                          <p className="text-sm text-gray-900 leading-[1.15]">{q.text}</p>
                          {q.image && (
                            <div className="max-w-sm">
                              <img src={q.image} alt="Soal" className="rounded-lg shadow-sm" referrerPolicy="no-referrer" />
                            </div>
                          )}
                        </div>
                      )}
                      
                      {q.options && q.options.length > 0 && (
                        <div className={optionLayoutClass}>
                          {q.options.map((opt, i) => (
                            <div key={i} className="flex gap-1.5 text-sm text-gray-800 items-baseline leading-[1.15] group/opt">
                              <span className="font-semibold shrink-0">{String.fromCharCode(97 + i)}.</span>
                              {editingOptionsId === q.id ? (
                                <input
                                  className="flex-1 p-1 border border-orange-300 rounded outline-none text-xs"
                                  value={opt}
                                  onChange={(e) => handleEditOption(q.id, i, e.target.value)}
                                />
                              ) : (
                                <span>{stripOptionPrefix(opt)}</span>
                              )}
                            </div>
                          ))}
                        </div>
                      )}

                      {/* Question Actions (Hidden in Print & PDF Export) */}
                      {!isExportingPdf && (
                      <div data-pdf-hide="true" className="flex flex-wrap items-center gap-2 pt-2.5 border-t border-gray-100 mt-2 print:hidden transition-all">
                        <button 
                          onClick={() => setEditingId(editingId === q.id ? null : q.id)} 
                          className={cn(
                            "flex items-center gap-1.5 text-[10px] font-bold px-2.5 py-1.5 rounded-lg transition-all shadow-sm border",
                            editingId === q.id 
                              ? "bg-blue-600 text-white border-blue-600" 
                              : "text-blue-600 bg-white border-blue-100 hover:bg-blue-50"
                          )}
                          title="Edit Teks Soal"
                        >
                          <Edit3 className="w-3.5 h-3.5" /> {editingId === q.id ? "Selesai" : "Edit Soal"}
                        </button>
                        
                        {q.options && (
                          <button 
                            onClick={() => setEditingOptionsId(editingOptionsId === q.id ? null : q.id)} 
                            className={cn(
                              "flex items-center gap-1.5 text-[10px] font-bold px-2.5 py-1.5 rounded-lg transition-all shadow-sm border",
                              editingOptionsId === q.id 
                                ? "bg-purple-600 text-white border-purple-600" 
                                : "text-purple-600 bg-white border-purple-100 hover:bg-purple-50"
                            )}
                            title="Edit Pilihan Jawaban"
                          >
                            <Edit3 className="w-3.5 h-3.5" /> {editingOptionsId === q.id ? "Selesai" : "Edit Opsi"}
                          </button>
                        )}

                        <button 
                          onClick={() => setEditingAnswerId(editingAnswerId === q.id ? null : q.id)} 
                          className={cn(
                            "flex items-center gap-1.5 text-[10px] font-bold px-2.5 py-1.5 rounded-lg transition-all shadow-sm border",
                            editingAnswerId === q.id 
                              ? "bg-orange-600 text-white border-orange-600" 
                              : "text-orange-600 bg-white border-orange-100 hover:bg-orange-50"
                          )}
                          title="Edit Kunci Jawaban"
                        >
                          <Edit3 className="w-3.5 h-3.5" /> {editingAnswerId === q.id ? "Selesai" : "Edit Kunci"}
                        </button>

                        <button 
                          onClick={() => handleAddImage(q.id)} 
                          className="flex items-center gap-1.5 text-[10px] font-bold text-emerald-600 bg-white border border-emerald-100 hover:bg-emerald-50 px-2.5 py-1.5 rounded-lg shadow-sm transition-all"
                          title="Tambah/Ganti Gambar"
                        >
                          <ImageIcon className="w-3.5 h-3.5" /> {q.image ? "Ganti Gambar" : "Tambah Gambar"}
                        </button>

                        {q.image && (
                          <button 
                            onClick={() => handleRemoveImage(q.id)} 
                            className="flex items-center gap-1.5 text-[10px] font-bold text-red-600 bg-white border border-red-100 hover:bg-red-50 px-2.5 py-1.5 rounded-lg shadow-sm transition-all"
                            title="Hapus Gambar"
                          >
                            <Trash2 className="w-3.5 h-3.5" /> Hapus Gambar
                          </button>
                        )}

                        <button 
                          onClick={() => handleDeleteQuestion(index)} 
                          className="flex items-center gap-1.5 text-[10px] font-bold text-red-600 bg-white border border-red-100 hover:bg-red-50 px-2.5 py-1.5 rounded-lg shadow-sm transition-all"
                          title="Hapus Soal Ini"
                        >
                          <Trash2 className="w-3.5 h-3.5" /> Hapus Soal
                        </button>
                        
                        <button 
                          onClick={handleAddQuestion} 
                          className="flex items-center gap-1.5 text-[10px] font-bold text-green-600 bg-white border border-green-100 hover:bg-green-50 px-2.5 py-1.5 rounded-lg shadow-sm transition-all"
                          title="Tambah Soal Baru"
                        >
                          <Plus className="w-3.5 h-3.5" /> Tambah Soal
                        </button>
                      </div>
                      )}

                      {editingAnswerId === q.id && (
                        <div className="mt-2 p-3 bg-orange-50 rounded-lg border border-orange-100 animate-in fade-in slide-in-from-top-1">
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
                );
              })}
            </div>
          )}

          {activeTab === "kunci" && (
            <div className="space-y-6">
              <h2 className="text-lg font-bold border-b border-gray-200 pb-2 uppercase">V. Kunci Jawaban & Pembahasan</h2>
              <div className="space-y-4">
                {result.kunciJawaban.map((item, index) => {
                  const question = result.questions[index];
                  return (
                    <div key={item.no} className="p-5 bg-white rounded-2xl border border-gray-200 shadow-sm hover:shadow-md transition-all">
                      <div className="flex items-start gap-4">
                        <span className="flex-shrink-0 w-10 h-10 bg-green-600 text-white rounded-xl flex items-center justify-center font-black text-lg shadow-lg shadow-green-100">
                          {item.no}
                        </span>
                        <div className="flex-1 space-y-3">
                          <div className="pb-2 border-b border-gray-50">
                            <p className="text-xs font-bold text-gray-400 uppercase tracking-widest mb-1">Pertanyaan:</p>
                            <p className="text-sm text-gray-700 line-clamp-2 italic">"{question?.text}"</p>
                          </div>
                          
                          <div className="flex items-center gap-2">
                            <span className="px-2 py-1 bg-green-100 text-green-700 rounded text-[10px] font-bold uppercase">Kunci</span>
                            <p className="font-black text-gray-900 text-lg">{item.jawaban}</p>
                          </div>

                          {item.penjelasan && (
                            <div className="bg-orange-50/50 p-3 rounded-xl border border-orange-100/50">
                              <p className="text-[10px] font-bold text-orange-700 uppercase tracking-widest mb-1">Pembahasan:</p>
                              <p className="text-sm text-gray-600 leading-relaxed">{item.penjelasan}</p>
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
            <div className="space-y-6">
              <h2 className="text-lg font-bold border-b border-gray-200 pb-2">II. KISI-KISI SOAL</h2>
              <table className="w-full border-collapse border border-black text-xs">
                <thead>
                  <tr className="bg-gray-100">
                    <th className="border border-black p-2 w-8">No</th>
                    <th className="border border-black p-2">Kompetensi Dasar</th>
                    <th className="border border-black p-2">Materi</th>
                    <th className="border border-black p-2">Indikator Soal</th>
                    <th className="border border-black p-2 w-12">Level</th>
                    <th className="border border-black p-2">Bentuk</th>
                    <th className="border border-black p-2 w-8">No Soal</th>
                  </tr>
                </thead>
                <tbody>
                  {result.kisiKisi.map((item, i) => (
                    <tr key={i}>
                      <td className="border border-black p-2 text-center">{item.no}</td>
                      <td className="border border-black p-2">{item.kompetensiDasar}</td>
                      <td className="border border-black p-2">{item.materi}</td>
                      <td className="border border-black p-2">{item.indikatorSoal}</td>
                      <td className="border border-black p-2 text-center uppercase">{item.levelKognitif}</td>
                      <td className="border border-black p-2 capitalize">{item.bentukSoal}</td>
                      <td className="border border-black p-2 text-center">{item.nomorSoal}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {activeTab === "rubrik" && (
            <div className="space-y-6">
              <h2 className="text-lg font-bold border-b border-gray-200 pb-2">III. RUBRIK PENILAIAN</h2>
              <div className="space-y-8">
                {result.questions.map((q, qIdx) => {
                  const items = result.rubrik.filter(r => r.noSoal === qIdx + 1);
                  if (items.length === 0) return null;
                  
                  return (
                    <div key={qIdx} className="space-y-3">
                      <h3 className="text-sm font-bold bg-gray-50 px-3 py-2 border border-gray-300 rounded text-gray-900 tabular-nums">
                        Soal Nomor {qIdx + 1}
                      </h3>
                      <table className="w-full border-collapse border border-black text-xs">
                        <thead>
                          <tr className="bg-gray-100">
                            <th className="border border-black p-2 w-32">Aspek Penilaian</th>
                            <th className="border border-black p-2">Kriteria Skor</th>
                            <th className="border border-black p-2 w-16">Skor</th>
                          </tr>
                        </thead>
                        <tbody>
                          {items.map((item, i) => (
                            <tr key={i}>
                              <td className="border border-black p-2 font-bold">{item.aspek}</td>
                              <td className="border border-black p-2">{item.kriteria}</td>
                              <td className="border border-black p-2 text-center">{item.skor}</td>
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
            <div className="space-y-8">
              <h2 className="text-lg font-bold border-b border-gray-200 pb-2 uppercase">IV. Kartu Soal</h2>
              <div className="grid grid-cols-1 gap-10">
                {result.kartuSoal.map((item, i) => (
                  <div key={i} className="bg-white border-2 border-black overflow-hidden shadow-sm">
                    {/* Header Kartu Soal */}
                    <div className="bg-gray-100 border-b-2 border-black p-3 text-center">
                      <h3 className="font-black text-sm uppercase tracking-tighter">KARTU SOAL NOMOR {i + 1}</h3>
                    </div>

                    <div className="p-0">
                      <table className="w-full border-collapse text-[11px]">
                        <tbody>
                          <tr>
                            <td className="border-b border-r border-black p-2 font-bold w-1/3 bg-gray-50">Kompetensi Dasar / CP</td>
                            <td className="border-b border-black p-2">{item.kompetensiDasar}</td>
                          </tr>
                          <tr>
                            <td className="border-b border-r border-black p-2 font-bold bg-gray-50">Materi</td>
                            <td className="border-b border-black p-2">{item.materi}</td>
                          </tr>
                          <tr>
                            <td className="border-b border-r border-black p-2 font-bold bg-gray-50">Indikator Soal</td>
                            <td className="border-b border-black p-2">{item.indikatorSoal}</td>
                          </tr>
                          <tr>
                            <td className="border-b border-r border-black p-2 font-bold bg-gray-50">Level Kognitif</td>
                            <td className="border-b border-black p-2 uppercase">{item.levelKognitif}</td>
                          </tr>
                        </tbody>
                      </table>

                      <div className="p-4 space-y-4">
                        <div className="space-y-2">
                          <p className="text-xs font-bold uppercase tracking-widest text-gray-400">Butir Soal:</p>
                          <div className="text-sm leading-relaxed text-gray-800 whitespace-pre-wrap">
                            {item.soal}
                          </div>
                        </div>

                        <div className="mt-6 pt-4 border-t border-dashed border-gray-300">
                          <div className="flex items-center gap-1.5 mb-2 text-green-700">
                            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                            <p className="text-xs font-bold uppercase tracking-wider">Kunci Jawaban:</p>
                          </div>
                          <div className="bg-green-50 p-3 rounded-lg border border-green-200 text-sm font-bold text-green-900">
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
