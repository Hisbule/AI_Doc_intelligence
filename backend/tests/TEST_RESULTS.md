# Automated Test Results

Executed `pytest -v -W ignore::DeprecationWarning` in `backend/`:

```text
============================= test session starts =============================
platform win32 -- Python 3.13.12, pytest-8.3.4, pluggy-1.7.0 -- G:\ai-doc-intelligence\backend\venv\Scripts\python.exe
cachedir: .pytest_cache
rootdir: G:\ai-doc-intelligence\backend
plugins: anyio-4.16.0
collecting ... collected 14 items

tests/test_api.py::test_health_and_end_to_end_csv_workflow PASSED        [  7%]
tests/test_api.py::test_failure_scenarios_and_api_key PASSED             [ 14%]
tests/test_extractor.py::test_heuristic_extraction_complete_invoice PASSED [ 21%]
tests/test_extractor.py::test_missing_fields_are_null_not_hallucinated PASSED [ 28%]
tests/test_extractor.py::test_structured_row_with_line_items PASSED      [ 35%]
tests/test_extractor.py::test_llm_provider_mock_and_fallback PASSED      [ 42%]
tests/test_processor.py::test_csv_processing PASSED                      [ 50%]
tests/test_processor.py::test_excel_multisheet_processing PASSED         [ 57%]
tests/test_processor.py::test_digital_multipage_pdf_processing PASSED    [ 64%]
tests/test_processor.py::test_scanned_pdf_ocr_fallback PASSED            [ 71%]
tests/test_processor.py::test_image_ocr_and_multipage_tiff_and_corrupt PASSED [ 78%]
tests/test_processor.py::test_corrupted_pdf_and_empty_csv_raise PASSED   [ 85%]
tests/test_validator.py::test_math_mismatch_and_missing_fields PASSED    [ 92%]
tests/test_validator.py::test_duplicate_and_pdf_excel_cross_verification PASSED [100%]

============================= 14 passed in 11.50s =============================
```
