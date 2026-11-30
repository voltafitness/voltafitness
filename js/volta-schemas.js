var VoltaSchemas = (function () {
  'use strict';

  var emailRegex = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;
  var passwordMinLength = 6;
  var passwordMaxLength = 100;
  var nameMinLength = 2;
  var nameMaxLength = 50;

  function validateEmail(email) {
    if (!email || typeof email !== 'string') return { valid: false, error: 'Email is required' };
    var trimmed = email.trim();
    if (trimmed.length === 0) return { valid: false, error: 'Email is required' };
    if (trimmed.length > 254) return { valid: false, error: 'Email is too long' };
    if (!emailRegex.test(trimmed)) return { valid: false, error: 'Invalid email format' };
    return { valid: true, value: trimmed };
  }

  function validatePassword(password) {
    if (!password || typeof password !== 'string') return { valid: false, error: 'Password is required' };
    if (password.length < passwordMinLength) return { valid: false, error: 'Password must be at least ' + passwordMinLength + ' characters' };
    if (password.length > passwordMaxLength) return { valid: false, error: 'Password is too long' };
    return { valid: true, value: password };
  }

  function validateName(name) {
    if (!name || typeof name !== 'string') return { valid: false, error: 'Name is required' };
    var trimmed = name.trim();
    if (trimmed.length < nameMinLength) return { valid: false, error: 'Name must be at least ' + nameMinLength + ' characters' };
    if (trimmed.length > nameMaxLength) return { valid: false, error: 'Name is too long' };
    if (/[<>{}]/.test(trimmed)) return { valid: false, error: 'Name contains invalid characters' };
    return { valid: true, value: trimmed };
  }

  function validateAge(age) {
    var n = parseInt(age, 10);
    if (isNaN(n)) return { valid: false, error: 'Age must be a number' };
    if (n < 5 || n > 120) return { valid: false, error: 'Age must be between 5 and 120' };
    return { valid: true, value: n };
  }

  function validateWeight(weight) {
    var n = parseFloat(weight);
    if (isNaN(n)) return { valid: false, error: 'Weight must be a number' };
    if (n < 20 || n > 500) return { valid: false, error: 'Weight must be between 20 and 500 kg' };
    return { valid: true, value: n };
  }

  function validateHeight(height) {
    var n = parseFloat(height);
    if (isNaN(n)) return { valid: false, error: 'Height must be a number' };
    if (n < 50 || n > 300) return { valid: false, error: 'Height must be between 50 and 300 cm' };
    return { valid: true, value: n };
  }

  function validateGender(gender) {
    var valid = ['Male', 'Female', 'Other'];
    if (!gender || valid.indexOf(gender) === -1) return { valid: false, error: 'Invalid gender value' };
    return { valid: true, value: gender };
  }

  function validateGoal(goal) {
    var valid = ['Lose weight', 'Build muscle', 'Stay healthy', 'Improve endurance'];
    if (!goal || valid.indexOf(goal) === -1) return { valid: false, error: 'Invalid goal value' };
    return { valid: true, value: goal };
  }

  function validateAuthData(data) {
    var errors = [];
    var emailResult = validateEmail(data.email);
    if (!emailResult.valid) errors.push(emailResult.error);
    var passResult = validatePassword(data.password);
    if (!passResult.valid) errors.push(passResult.error);
    return { valid: errors.length === 0, errors: errors, email: emailResult.value, password: passResult.value };
  }

  function validateProfileData(data) {
    var errors = [];
    var cleaned = {};
    var nameResult = validateName(data.name);
    if (!nameResult.valid) errors.push(nameResult.error); else cleaned.name = nameResult.value;
    var genderResult = validateGender(data.gender);
    if (!genderResult.valid) errors.push(genderResult.error); else cleaned.gender = genderResult.value;
    var ageResult = validateAge(data.age);
    if (!ageResult.valid) errors.push(ageResult.error); else cleaned.age = ageResult.value;
    var heightResult = validateHeight(data.height);
    if (!heightResult.valid) errors.push(heightResult.error); else cleaned.height = heightResult.value;
    var weightResult = validateWeight(data.weight);
    if (!weightResult.valid) errors.push(weightResult.error); else cleaned.weight = weightResult.value;
    var goalResult = validateGoal(data.goal);
    if (!goalResult.valid) errors.push(goalResult.error); else cleaned.goal = goalResult.value;
    return { valid: errors.length === 0, errors: errors, data: cleaned };
  }

  function sanitizeString(str) {
    if (typeof str !== 'string') return '';
    return str.replace(/[<>{}]/g, '').trim();
  }

  return {
    validateEmail: validateEmail,
    validatePassword: validatePassword,
    validateName: validateName,
    validateAge: validateAge,
    validateWeight: validateWeight,
    validateHeight: validateHeight,
    validateGender: validateGender,
    validateGoal: validateGoal,
    validateAuthData: validateAuthData,
    validateProfileData: validateProfileData,
    sanitizeString: sanitizeString,
    schemas: {
      email: { type: 'string', regex: emailRegex, required: true, maxLength: 254 },
      password: { type: 'string', required: true, minLength: passwordMinLength, maxLength: passwordMaxLength },
      name: { type: 'string', required: true, minLength: nameMinLength, maxLength: nameMaxLength },
      age: { type: 'number', required: true, min: 5, max: 120 },
      weight: { type: 'number', required: true, min: 20, max: 500 },
      height: { type: 'number', required: true, min: 50, max: 300 },
      gender: { type: 'enum', values: ['Male', 'Female', 'Other'], required: true },
      goal: { type: 'enum', values: ['Lose weight', 'Build muscle', 'Stay healthy', 'Improve endurance'], required: true }
    }
  };
})();
