-- 8070/3 is squamous cell carcinoma. Small cell carcinoma is 8041/3 in ICD-O-3,
-- the edition used by the other codes in this table.
-- The old values are part of the condition, so an edited row is left untouched.
update lib_hospital.diagnoses
set name = replace(name, 'ICD-O: 8070/ 3', 'ICD-O: 8041/ 3'),
    icdo_code = 'ICD-O: 8041/ 3'
where id = 183
  and icdo_code = 'ICD-O: 8070/ 3'
  and name like '%Small cell carcinoma of the lung%';
